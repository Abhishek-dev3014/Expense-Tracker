"""Check the local seed model on pinned synthetic bank data without fitting it.

From ml-service run python -m training.public_benchmark --raw-dir training/raw.
Only use with the local seed model. External-data candidates use these CSVs
for development and must instead use their own held-out test partitions.
"""

import argparse
import csv
import hashlib
import json
from pathlib import Path
import re

import joblib

from categorization import categorize
from training.corpus import MAPPING, SOURCES, family
from training.metrics import metrics
from training.seed import ROOT, load_training, training_hash


def public_rows(raw_dir, source, exclude):
    path = raw_dir / (source + ".csv")
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCES[source]["sha256"]:
        raise ValueError("Public CSV checksum mismatch")
    # Only compatible debit purposes. Keep the raw narration for both models,
    # even when it contains a merchant handle or a synthetic bank reference.
    labels = {**MAPPING[source], "Insurance": "Insurance"}
    groups = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            category = labels.get(row["category"])
            text = row.get("text") or row["description"]
            if not category or "[credit]" in text.casefold():
                continue
            if category == "Transport" and re.search("irctc|railway|flight|airline", text, re.I):
                continue
            key = family(text)
            if not key or key in exclude or len(text) > 500:
                continue
            by_label = groups.setdefault(key, {})
            by_label[category] = min(text, by_label.get(category, text), key=lambda s: (len(s), s))
    return [(label, text) for group in groups.values() if len(group) == 1 for label, text in group.items()]


def score(rows, predict):
    expected, texts = zip(*rows)
    predicted = predict(texts)
    result = metrics(expected, predicted, sorted(set(expected)))
    return {
        k: result[k]
        for k in ("count", "accuracy", "accepted_accuracy", "coverage", "macro_precision", "macro_f1")
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, required=True)
    args = parser.parse_args()
    examples, _ = load_training()
    exclude = {family(t) for t in examples}
    artifacts = ROOT / "model_artifacts"
    meta = json.loads((artifacts / "metadata.json").read_text())
    if training_hash(examples) != meta["training_sha256"]:
        raise ValueError("Retrain the local seed model before running this check")
    vectorizer = joblib.load(artifacts / "vectorizer.pkl")
    model = joblib.load(artifacts / "model.pkl")

    def predict(texts):
        return [r["predicted_category"] for r in categorize(vectorizer, model, texts, meta)]

    results = {source: score(public_rows(args.raw_dir, source, exclude), predict) for source in SOURCES}
    print(json.dumps({"model_version": meta["model_version"], "synthetic_bank_examples": results}, indent=2))


if __name__ == "__main__":
    main()
