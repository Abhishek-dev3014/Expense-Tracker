"""Measure import category accuracy on pinned synthetic Indian debit descriptions.

Run from ml-service with python -m training.statement_benchmark --raw-dir training/raw.
Uses the real web CSV parser and packaged ML model. Requires Node. No customer data,
training or network. The ready gate mirrors StatementImportService for a new user
without saved rules, existing history or duplicate references.
"""
import argparse
import csv
import io
import json
from pathlib import Path
import subprocess

import joblib

from categorization import categorize
from training.public_benchmark import public_rows
from training.corpus import family
from training.seed import ROOT, load_training, training_hash


def parse(texts):
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(["Txn Date", "Narration", "Withdrawal Amt.", "Deposit Amt."])
    for index, text in enumerate(texts):
        writer.writerow(["05/03/2025", text, f"{index + 100}.25", ""])
    code = """
        import {readFileSync} from 'node:fs'
        import {parseStatementCsv, suggestMapping, statementRows} from './src/utils/importTransactions.js'
        const table = parseStatementCsv(readFileSync(0, 'utf8'))
        const rows = statementRows(table, suggestMapping(table))
        console.log(JSON.stringify(rows.map(r => [r.title, r.reasons, r.type, r.date, r.amount])))
    """
    result = subprocess.run(
        ["node", "--input-type=module", "-e", code],
        input=stream.getvalue(), cwd=ROOT.parent / "frontend" / "expense-tracker",
        encoding="utf-8", check=True, capture_output=True,
    )
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, required=True)
    parser.add_argument("--clip", type=int, help="Evaluate only longer parsed titles, clipped to this many characters")
    args = parser.parse_args()
    if args.clip is not None and args.clip < 1:
        parser.error("--clip must be positive")
    examples, _ = load_training()
    artifacts = ROOT / "model_artifacts"
    meta = json.loads((artifacts / "metadata.json").read_text())
    if training_hash(examples) != meta["training_sha256"]:
        raise ValueError("Check local model version before measuring import quality")
    labels, texts = zip(*public_rows(args.raw_dir, "indian", {family(t) for t in examples}))
    rows = parse(texts)
    assert len(rows) == len(labels)
    assert all(row[2:] == ["expense", "2025-03-05", f"{i + 100}.25"] for i, row in enumerate(rows))
    if args.clip:
        clipped = [(label, [row[0][:args.clip].strip(), *row[1:]])
                   for label, row in zip(labels, rows, strict=True) if len(row[0]) > args.clip]
        if not clipped:
            parser.error("No titles longer than the clip limit")
        labels, rows = zip(*clipped)
    predictions = categorize(joblib.load(artifacts / "vectorizer.pkl"),
                             joblib.load(artifacts / "model.pkl"), [row[0] for row in rows], meta)
    results = {"model": meta["model_version"], "total": len(labels), "categories": len(set(labels))}
    if args.clip:
        results["clip"] = args.clip
    eligible = [bool(row[0]) and not p["needs_review"] for row, p in zip(rows, predictions)]
    ready = [valid and not row[1] and p["confidence"] >= 0.65
             for valid, row, p in zip(eligible, rows, predictions)]
    for key, mask in [("suggested", eligible), ("ready", ready)]:
        correct = sum(ok and p["predicted_category"] == label
                      for ok, p, label in zip(mask, predictions, labels))
        results[key] = dict(count=sum(mask), correct=correct, coverage=sum(mask) / len(labels),
                            precision=correct / max(sum(mask), 1), correct_over_all=correct / len(labels))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
