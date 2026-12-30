"""Reproducible training with unique descriptions and a separate evaluation corpus.

Run in the pinned ML runtime: python train.py
The legacy CSV and authored examples are deduplicated before splitting.
Curated regression descriptions are excluded from fitting.
"""

import hashlib
import json
from collections import Counter
from pathlib import Path

import joblib
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion

from threadpoolctl import threadpool_limits
from concepts import purchase_concepts
from hindi import script_form
from training.seed import HINDI_FORMS, STOP_WORDS, hindi_groups, load_training, training_hash
from training.metrics import metrics, quality_gate
from training.corpus import Record, family
from text_processing import clean_text
from categorization import categorize
from training.groups import cluster_families, folds

ROOT = Path(__file__).resolve().parent
VERSION = "2026-12-30-v7"
THRESHOLD = 0.35
MARGIN = 0.10
# Ram can be a person's name and "local" describes both shops and transit.
# Keep these exclusions specific to prediction. STOP_WORDS also defines the
# evaluation families, which must stay stable when changing model features.
WORD_EXCLUSIONS = sorted(set(STOP_WORDS) | {"ram", "local"})


def features():
    return FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(
                    token_pattern=r"(?u)[\w\u0900-\u0963\u0970-\u097f]{2,}",
                    ngram_range=(1, 2),
                    stop_words=WORD_EXCLUSIONS,
                    sublinear_tf=True,
                ),
            ),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=2, sublinear_tf=True)),
            ("concept", TfidfVectorizer(analyzer=purchase_concepts, binary=True, use_idf=False)),
        ],
        transformer_weights={"word": 1.4, "char": 1.0, "concept": 1.6},
    )


def fit(texts, labels):
    vectorizer = features()
    matrix = vectorizer.fit_transform(texts)
    model = LogisticRegression(C=12, max_iter=2000, class_weight="balanced", random_state=42)
    model.fit(matrix, labels)
    return vectorizer, model


def save_artifacts(directory, vectorizer, model):
    # scikit-learn 1.8 caches id(stop_words), a process-local pointer, during
    # tokenization. It is recalculated on first use and is not a fitted weight.
    for _, transformer in vectorizer.transformer_list:
        vars(transformer).pop("_stop_words_id", None)
    joblib.dump(model, directory / "model.pkl")
    joblib.dump(vectorizer, directory / "vectorizer.pkl")
    return {
        name: hashlib.sha256((directory / name).read_bytes()).hexdigest()
        for name in ("model.pkl", "vectorizer.pkl")
    }


def predict(vectorizer, model, texts):
    config = {"min_confidence": THRESHOLD, "min_margin": MARGIN, "model_version": VERSION}
    return [result["predicted_category"] for result in categorize(vectorizer, model, texts, config)]


def fixture(name, examples):
    data = json.loads((ROOT / f"tests/fixtures/{name}.json").read_text())
    rows = [(text, category) for category, texts in data.items() for text in texts]
    if any(clean_text(text) in examples for text, _ in rows):
        raise ValueError(f"Normalized {name} descriptions overlap training")
    if len({text for text, _ in rows}) != len(rows):
        raise ValueError(f"Repeated evaluation example in {name}")
    if not set(data) <= set(examples.values()) | {"General"}:
        raise ValueError(f"Unexpected category in {name}")
    return tuple(zip(*rows))


def counts(rows):
    return {
        "count": len(rows),
        "correct": sum(y == p for y, p in rows),
        "suggested": sum(p != "General" for _, p in rows),
    }


def grouped_hindi_report(records, predicted):
    """Score each source column using predictions from its held-out family."""
    by_text = {row.text: answer for row, answer in zip(records, predicted, strict=True)}
    groups = list(hindi_groups())
    return {
        script: counts([(label, by_text[variants[i]]) for label, variants in groups])
        for i, script in enumerate(HINDI_FORMS)
    }


def fixture_report(name, vectorizer, model, examples, labels):
    texts, expected = fixture(name, examples)
    answers = predict(vectorizer, model, texts)
    known = [(y, p) for y, p in zip(expected, answers) if y != "General"]
    negative = [p for y, p in zip(expected, answers) if y == "General"]
    summary = {}
    # The field notes include English, which cannot be distinguished from
    # Romanized Hindi by script alone.
    for script in HINDI_FORMS if name == "hindi_expenses" else ():
        rows = [
            (y, p)
            for t, y, p in zip(texts, expected, answers, strict=True)
            if y != "General" and script_form(t) == script
        ]
        summary[script] = counts(rows)
    summary["ambiguous_or_credit"] = {"count": len(negative), "abstained": negative.count("General")}
    result = metrics(*zip(*known), labels)
    summary["overall"] = {
        key: result[key]
        for key in ("count", "accuracy", "coverage", "accepted_accuracy", "macro_precision", "macro_f1")
    }
    return summary


def main():
    examples, source_rows = load_training()
    legacy_x, legacy_y = fixture("evaluation", examples)
    india_x, india_y = fixture("india_expenses", examples)
    labels = sorted(set(examples.values()))
    # Out-of-fold predictions cover every seed once, including rare categories.
    # Fit vocabulary and IDF only on the four training folds in each iteration.
    records = cluster_families(
        [Record(t, y, "fintrack_seed", family(t) or t) for t, y in sorted(examples.items())]
    )
    predicted = [None] * len(records)
    assignments = []
    fold_scores = []
    for index, (train, test) in enumerate(folds(records)):
        holdout = fit([records[i].text for i in train], [records[i].label for i in train])
        answers = predict(*holdout, [records[i].text for i in test])
        fold_scores.append(counts([(records[i].label, p) for i, p in zip(test, answers, strict=True)]))
        for i, answer in zip(test, answers, strict=True):
            assignments.append((index, records[i].text, records[i].group))
            predicted[i] = answer
    grouped = metrics([r.label for r in records], predicted, labels)

    vectorizer, model = fit(list(examples), list(examples.values()))
    legacy = predict(vectorizer, model, legacy_x)
    failures = [
        {"description": t, "expected": y, "actual": p}
        for t, y, p in zip(legacy_x, legacy_y, legacy)
        if y != p
    ]
    predictions = predict(vectorizer, model, india_x)
    known = [(y, p) for y, p in zip(india_y, predictions) if y != "General"]
    unknown = [p for y, p in zip(india_y, predictions) if y == "General"]
    india = metrics(*zip(*known), labels)
    report = {
        "model_version": VERSION,
        "sklearn_version": sklearn.__version__,
        "training_sha256": training_hash(examples),
        "concepts_sha256": hashlib.sha256((ROOT / "concepts.py").read_bytes()).hexdigest(),
        "fold_assignments_sha256": hashlib.sha256(json.dumps(assignments).encode()).hexdigest(),
        "fold_scores": fold_scores,
        "source_rows": source_rows,
        "unique_training_descriptions": len(examples),
        "training_by_category": dict(sorted(Counter(examples.values()).items())),
        "categories": labels,
        "min_confidence": THRESHOLD,
        "min_margin": MARGIN,
        "grouped_cross_validation": grouped,
        "offline_target_passed": quality_gate(grouped),
        "independent_curated_evaluation": {
            "count": len(legacy_x),
            "accuracy": 1 - len(failures) / len(legacy_x),
            "failures": failures,
        },
        "india_expenses": india,
        "hindi_grouped_cross_validation": grouped_hindi_report(records, predicted),
        "hindi_expenses": fixture_report("hindi_expenses", vectorizer, model, examples, labels),
        "field_notes": fixture_report("field_notes", vectorizer, model, examples, labels),
        "unknown_review": {"count": len(unknown), "abstained": unknown.count("General")},
        "production_ready": False,
        "limitations": "Authored data. Grouped 5-fold development check precedes refitting. Scores are not calibrated probabilities. Requires a consented customer benchmark before promotion.",
    }
    artifacts = ROOT / "model_artifacts"
    artifacts.mkdir(exist_ok=True)
    report["artifact_sha256"] = save_artifacts(artifacts, vectorizer, model)
    (artifacts / "metadata.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(VERSION, len(examples), "examples across", len(labels), "categories")
    for name, result in (("grouped cross-validation", grouped), ("India regression", india)):
        print(
            name,
            {
                key: result[key]
                for key in ("count", "accuracy", "macro_precision", "coverage", "accepted_accuracy")
            },
        )
    print("Hindi regression:", report["hindi_expenses"])
    print("Legacy failures:", failures, "Unknown review:", report["unknown_review"])


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        main()
