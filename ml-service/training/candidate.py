"""Train an isolated category candidate; never overwrite the serving artifacts.

python -m training.candidate --raw-dir /path/to/pinned/csvs --output training/runs/v5
Selection uses validation only. Test and regression results are reporting only.
"""
import argparse
import json
from pathlib import Path
import time
import platform

import sklearn
from sklearn.linear_model import LogisticRegression

from categorization import categorize
from text_processing import clean_text
from train import features, save_artifacts
from training.seed import FIXTURES
from training.corpus import load_corpus, fingerprint
from training.metrics import metrics, quality_gate
from training.groups import cluster_families, split

ROOT = Path(__file__).resolve().parents[1]
VERSION = "category-v5-candidate"


def predictions(vectorizer, model, rows, confidence, margin):
    meta = {"min_confidence": confidence, "min_margin": margin, "model_version": VERSION}
    return [r["predicted_category"] for r in categorize(vectorizer, model, [r.text for r in rows], meta)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--per-category", type=int, default=600)
    args = parser.parse_args()
    if args.per_category < 1:
        parser.error("--per-category must be positive")
    output = args.output.resolve()
    if output == (ROOT / "model_artifacts").resolve() or output.exists():
        parser.error("Use a NEW candidate directory; serving artifacts cannot be overwritten")
    records, audit = load_corpus(args.raw_dir, args.per_category)
    regression = json.loads((ROOT / "tests/fixtures/evaluation.json").read_text())
    reserved = {
        clean_text(t)
        for name in FIXTURES
        for texts in json.loads((ROOT / f"tests/fixtures/{name}.json").read_text()).values()
        for t in texts
    }
    audit["reserved_regression_overlap_removed"] = sum(r.text in reserved for r in records)
    records = cluster_families([r for r in records if r.text not in reserved])
    train, validation, test = split(records)
    labels = sorted({r.label for r in records})
    vectorizer = features()
    matrix = vectorizer.fit_transform([r.text for r in train])
    trials, candidates = [], []
    # Small predeclared grid: no test-driven threshold tuning.
    for c in (1, 4, 12):
        model = LogisticRegression(C=c, max_iter=2000, class_weight="balanced", random_state=42)
        model.fit(matrix, [r.label for r in train])
        for confidence, margin in ((0.25, 0.05), (0.35, 0.10), (0.50, 0.15)):
            result = metrics([r.label for r in validation], predictions(vectorizer, model, validation, confidence, margin), labels)
            trial = {"C": c, "min_confidence": confidence, "min_margin": margin,
                     **{k: result[k] for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "coverage")}}
            trials.append(trial)
            candidates.append((result["macro_f1"], result["accuracy"], -c, model, trial))
    selected = max(candidates, key=lambda item: item[:3])
    model, parameters = selected[3:]
    predicted = predictions(vectorizer, model, test, parameters["min_confidence"], parameters["min_margin"])
    result = metrics([r.label for r in test], predicted, labels)
    per_source = {}
    for source in sorted({r.source for r in test}):
        indices = [i for i, r in enumerate(test) if r.source == source]
        source_labels = sorted({test[i].label for i in indices})
        per_source[source] = metrics([test[i].label for i in indices], [predicted[i] for i in indices], source_labels)
    meta = {"model_version": VERSION + "-" + audit["corpus_sha256"][:10], "sklearn_version": sklearn.__version__, "python_version": platform.python_version(),
            "min_confidence": parameters["min_confidence"], "min_margin": parameters["min_margin"],
            "categories": labels, "data_audit": audit, "split_seed": 42,
            "split_counts": dict(zip(("train", "validation", "test"), map(len, (train, validation, test)))),
            "split_group_counts": dict(zip(("train", "validation", "test"), [len({r.group for r in p}) for p in (train, validation, test)])),
            "selection": {"metric": "validation_macro_f1", "trials": trials, "selected": parameters},
            "grouped_test": result, "test_by_source": per_source,
            "offline_target_passed": quality_gate(result), "production_ready": False,
            "promotion_status": "needs_customer_benchmark",
            "limitations": ["All evaluated sources are seed or synthetic data, not consenting customer traffic.",
                            "Template clustering reduces leakage but is not a merchant-disjoint or customer-disjoint benchmark.",
                            "Public labels were mapped and filtered, not individually human-reviewed.",
                            "Model scores are not calibrated correctness probabilities.",
                            "No production promotion occurs in this command."]}
    texts = [text for samples in regression.values() for text in samples]
    expected = [label for label, samples in regression.items() for _ in samples]
    answers = categorize(vectorizer, model, texts, meta)
    meta["curated_regression"] = {"count": len(texts), "accuracy": sum(r["predicted_category"] == y for r, y in zip(answers, expected)) / len(texts),
                                  "unknowns_abstained": all(r["needs_review"] for r, y in zip(answers, expected) if y == "General")}
    # Benchmark the exact candidate, without fitting test/validation into shipped files.
    start = time.perf_counter()
    categorize(vectorizer, model, texts, meta)
    meta["local_batch_ms"] = round((time.perf_counter() - start) * 1000, 2)
    output.mkdir(parents=True)
    meta["artifact_sha256"] = save_artifacts(output, vectorizer, model)
    meta["model_version"] = VERSION + "-" + fingerprint(json.dumps(meta["artifact_sha256"], sort_keys=True))[:12]
    (output / "metadata.json").write_text(json.dumps(meta, indent=2, allow_nan=False) + "\n")
    # Fingerprints rather than raw descriptions in the reproducibility manifest.
    manifest = [{"text_sha256": fingerprint(r.text), "group": r.group, "label": r.label, "source": r.source, "split": name}
                for name, rows in zip(("train", "validation", "test"), (train, validation, test)) for r in rows]
    (output / "split_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps({"output": str(output), "unique_descriptions": len(records), "metrics": {k: result[k] for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "coverage")},
                      "offline_target_passed": meta["offline_target_passed"], "production_ready": False}, indent=2))

if __name__ == "__main__":
    main()
