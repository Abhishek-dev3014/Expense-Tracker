"""Evaluate a local trusted candidate on a customer-confirmed CSV; never fit it.

CSV: description,category,consented. Keep it local and out of source control.
python -m training.benchmark --model training/runs/v3 --csv evaluation/private-data/reviews.csv --output evaluation/reports/customer.json
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import joblib
from categorization import categorize
from text_processing import clean_text
from training.corpus import fingerprint
from training.metrics import metrics, quality_gate
from training.seed import FIXTURES, ROOT, load_training, training_hash


def load_rows(path, labels, training_hashes):
    texts, expected, seen = [], [], set()
    with Path(path).open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        if not {'description', 'category', 'consented'}.issubset(reader.fieldnames or []):
            raise ValueError('Missing benchmark columns')
        for line, row in enumerate(reader, 2):
            text = clean_text(row['description'])
            if row['consented'].lower() != 'true' or row['category'] not in labels or not text or len(row['description']) > 500:
                raise ValueError(f'Unconfirmed or invalid benchmark row {line}')
            if text in seen or fingerprint(text) in training_hashes:
                raise ValueError(f'Duplicate or training-overlapping benchmark row {line}')
            seen.add(text)
            texts.append(row['description'])
            expected.append(row['category'])
    if not texts:
        raise ValueError('Provide actual confirmed examples; the empty template is not data')
    return texts, expected


def excluded_hashes(directory, metadata):
    # A refit of the local seed uses the entire corpus. Isolated experiments
    # instead store an explicit manifest of all three development partitions.
    if "training_sha256" in metadata:
        examples, _ = load_training()
        if training_hash(examples) != metadata["training_sha256"]:
            raise ValueError("Training examples no longer match the saved model")
        used = {fingerprint(text) for text in examples}
    else:
        manifest = json.loads((directory / "split_manifest.json").read_text())
        used = {r["text_sha256"] for r in manifest}
    for name in FIXTURES:
        fixture = json.loads((ROOT / f"tests/fixtures/{name}.json").read_text())
        used.update(fingerprint(clean_text(t)) for rows in fixture.values() for t in rows)
    return used


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', type=Path, required=True, help='Locally trained, trusted artifact directory')
    parser.add_argument('--csv', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    metadata = json.loads((args.model / 'metadata.json').read_text())
    used = excluded_hashes(args.model, metadata)
    texts, expected = load_rows(args.csv, metadata['categories'], used)
    for name in ('model.pkl', 'vectorizer.pkl'):
        expected_hash = metadata.get('artifact_sha256', {}).get(name)
        if not expected_hash or hashlib.sha256((args.model / name).read_bytes()).hexdigest() != expected_hash:
            raise ValueError('Missing or mismatched candidate artifact checksum')
    vectorizer, model = joblib.load(args.model / 'vectorizer.pkl'), joblib.load(args.model / 'model.pkl')
    predictions = categorize(vectorizer, model, texts, metadata)
    scores = metrics(expected, [r['predicted_category'] for r in predictions], metadata['categories'])
    report = {'model_version': metadata['model_version'], 'data_sha256': hashlib.sha256(args.csv.read_bytes()).hexdigest(),
              'metrics': scores, 'metric_target_passed': quality_gate(scores), 'production_ready': False,
              'limitations': ['Exact overlap with candidate development data is rejected; semantic overlap needs reviewer inspection.',
                             'This caller-supplied sample does not establish representative traffic, user-disjoint coverage or permission by itself.',
                             'Manual release review and API regression tests remain required.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    print('Benchmark written without descriptions or account identifiers.')

if __name__ == '__main__':
    main()
