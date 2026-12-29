"""Audited text-only category corpus. Public labels never become personal ratings."""
import csv
from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
import re

from text_processing import clean_text
from training.seed import load_training, STOP_WORDS

SOURCES = {
    "us": {"repository": "DoDataThings/us-bank-transaction-categories-v2",
           "revision": "3e8d052cb7b362fb1a04b6064d2331982553ea56",
           "file": "transactions-synthetic.csv", "license": "MIT",
           "sha256": "0424aed6e76f74a5b3b1ff61ccec43bc321622e6806da353b910b3b2c8108f6e"},
    "indian": {"repository": "Sumeetgpt/indian-transaction-categorization-synthetic",
               "revision": "3d999ade82265b95f66db004f967cc3219009df6",
               "file": "synthetic_indian_transactions.csv", "license": "MIT",
               "sha256": "a9100482bcc396d799d15d5653b52b59823d76cd2b69ff06408e2c72e26fc088"},
}
# Broad, incompatible categories are excluded, not guessed into narrower labels.
MAPPING = {
    "us": {"Restaurants": "Food", "Groceries": "Grocery", "Transportation": "Transport",
           "Travel": "Travel", "Healthcare": "Health", "Education": "Education",
           "Entertainment": "Entertainment", "Rent": "Rent", "Utilities": "Utilities"},
    "indian": {"Groceries": "Grocery", "Eating Out": "Food", "Medicine & Pharmacy": "Health",
               "Hospital & Medical": "Health", "Utilities": "Utilities", "Education": "Education",
               "Entertainment & Subscriptions": "Entertainment", "Travel": "Travel",
               "Transportation & Gas": "Transport"},
}

@dataclass(frozen=True)
class Record:
    text: str
    label: str
    source: str
    group: str


def fingerprint(value):
    return hashlib.sha256(value.encode()).hexdigest()


def family(text):
    """Conservative template fingerprint, independent of category labels.

    Strip reference/address suffixes and generic narration words. Related families
    are also clustered by character similarity before splitting (candidate.py).
    """
    text = re.sub(r"\[debit\]|\[credit\]", " ", text, flags=re.I)
    text = re.split(r"\b(?:web id|ppd id|ref#|ref:)|#|\b\d+\s+[a-z]+\s+(?:st|rd|ave|blvd|ln|ct|pkwy)\b", text, maxsplit=1, flags=re.I)[0]
    tokens = clean_text(text).split()
    noise = set(STOP_WORDS) | set("debit credit preauthorized preapproved withdrawal withdraw from to ach ppd pymt pmt inst xfer paypal pypl usa us in pos id card terminal".split())
    # Shared geographic suffixes are not merchant evidence.
    noise |= set("delhi mumbai bangalore bengaluru chennai pune hyderabad kolkata india ca ny tx il nj fl ma nc wa orlando chicago houston oakland boston newark raleigh san jose york union city brooklyn".split())
    return " ".join(sorted(set(t for t in tokens if t not in noise and not any(c.isdigit() for c in t))))


def load_corpus(raw_dir=None, per_category=600):
    seed, source_rows = load_training()
    records = [Record(t, label, "fintrack_seed", family(t) or t) for t, label in sorted(seed.items())]
    audit = {"seed_raw_rows": source_rows, "seed_unique": len(seed), "sources": {}, "excluded_label_conflicts": 0}
    if raw_dir:
        for source, metadata in SOURCES.items():
            path = Path(raw_dir) / f"{source}.csv"
            if hashlib.sha256(path.read_bytes()).hexdigest() != metadata["sha256"]:
                raise ValueError(f"Source checksum mismatch: {source}")
            stats = {**metadata, "raw_rows": 0, "excluded": 0, "eligible_unique": 0, "selected": 0}
            buckets = {}
            with path.open(encoding="utf-8-sig", newline="") as stream:
                for row in csv.DictReader(stream):
                    stats["raw_rows"] += 1
                    raw = row.get("description", row.get("text", ""))
                    label = MAPPING[source].get(row["category"])
                    # Source category conflicts with FinTrack purpose taxonomy, or credits.
                    if not label or "[credit]" in raw.lower() or (label == "Transport" and re.search(r"irctc|railway|flight|airline", raw, re.I)):
                        stats["excluded"] += 1
                        continue
                    text = clean_text(raw)
                    key = family(raw)
                    if not key or not text or len(raw) > 500:
                        stats["excluded"] += 1
                        continue
                    # One example per source/category/template family. Deterministic representative.
                    by_family = buckets.setdefault(label, {})
                    previous = by_family.get(key)
                    if previous is None or (len(text), text) < (len(previous), previous):
                        by_family[key] = text
            for label, examples in sorted(buckets.items()):
                stats["eligible_unique"] += len(examples)
                for key, text in sorted(examples.items(), key=lambda item: fingerprint(item[0]))[:per_category]:
                    records.append(Record(text, label, source, key))
                    stats["selected"] += 1
            audit["sources"][source] = stats
    # Conflicts are quarantined across every source rather than last-write-wins.
    labels_by_text, labels_by_group = {}, {}
    for row in records:
        labels_by_text.setdefault(row.text, set()).add(row.label)
        labels_by_group.setdefault(row.group, set()).add(row.label)
    result, seen = [], set()
    for row in records:
        if len(labels_by_text[row.text]) > 1 or len(labels_by_group[row.group]) > 1:
            audit["excluded_label_conflicts"] += 1
        elif row.text not in seen:
            seen.add(row.text)
            result.append(row)
    audit["unique_descriptions"] = len(result)
    audit["corpus_sha256"] = fingerprint(json.dumps([asdict(r) for r in result], sort_keys=True))
    return result, audit
