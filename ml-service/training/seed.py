"""Curated local examples and legacy source corrections shared by both trainers."""
import csv
import json
import hashlib
from pathlib import Path

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS
from hindi import script_form
from text_processing import clean_text

ROOT = Path(__file__).resolve().parents[1]
LABELS = {"Bills": "Utilities", "Healthcare": "Health", "Online Shopping": "Shopping"}
CORRECTIONS = {
    "Amazon order for shoes": "Clothing", "Ajio clothing order": "Clothing",
    "Bought headphones from Myntra": "Electronics", "Diesel for generator": "Utilities",
    "Bus booking RedBus": "Transport", "Transaction at Myntra": "Clothing",
    "Transaction at Ajio": "Clothing",
}
# Generic transaction words should not masquerade as evidence of a category.
STOP_WORDS = sorted(set(ENGLISH_STOP_WORDS) | {
    "bought", "new", "monthly", "purchase", "purchased", "paid", "payment",
    "order", "booking", "fee", "fees", "charges", "bill", "subscription",
    "membership", "week", "weekly", "weekend", "annual", "online", "store",
    "shop", "friends", "family", "home", "renewal", "renewed", "delivered",
    "transaction", "sent", "money", "transfer", "reference", "yesterday", "bank", "today", "day",
    # Issuers appear alongside unrelated merchants and transfers. Keep the
    # product name (e.g. Life or Lombard) as evidence, not the bank prefix.
    "hdfc", "sbi", "icici", "axis", "kotak", "pnb", "yes", "idfc",
    "com", "inc", "llc", "ltd", "city", "center", "usa", "terminal", "express",
    "salary", "wages", "ticket", "tickets",
    "autopay", "invoice", "india", "misc", "premium", "regular", "done",
    "expense", "expenses", "charge", "renew", "service", "services", "visit", "appointment", "work", "office", "centre", "maintenance", "dues",
    "ko", "theek", "karaya", "karwaya", "ke", "bhi", "wale", "wali", "kaam", "paise", "paisa",
    "kharcha", "ghar", "kharida", "kharidi", "kharide", "khareeda", "khareedi", "khareede", "aaya", "bhara", "gaya",
    "diye", "diya", "di", "naya", "nayi", "bhai", "bhaiya", "bhugtan", "bheje", "bheja",
    "वाले", "वाली", "पैसे", "रुपये", "पैसा", "खर्च", "खर्चा", "लिया", "ली", "कराया", "किये", "दिया",
    "भरा", "भर", "गई", "इस", "दिये", "खरीदा", "खरीदी", "खरीदे", "नया", "नई", "नयी", "भाई", "सामान",
    "करवाई", "किए", "एक", "दुकान", "घर", "ठीक", "आया", "भुगतान", "सेवा", "हिसाब", "ओर",
    "aur", "liye", "liya", "kiya", "mein", "mera", "meri", "se", "pe",
    "ka", "ki", "hai", "tha", "aaj", "kal", "naye", "kharch",
    "का", "की", "के", "को", "लिए", "में", "से", "और", "पर", "आज", "कल", "किया", "दिए", "गया", "महीने",
})


def training_hash(examples):
    return hashlib.sha256(json.dumps(examples, sort_keys=True).encode()).hexdigest()


HINDI_FORMS = ("devanagari", "romanized", "mixed")
FIXTURES = ("evaluation", "india_expenses", "hindi_expenses", "field_notes")


def hindi_groups():
    """Each row describes one purchase concept in three scripts/registers."""
    with (ROOT / "data/hindi_expenses.tsv").open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream, delimiter="\t")
        if reader.fieldnames != ["category", *HINDI_FORMS]:
            raise ValueError("Unexpected Hindi training columns")
        for row in reader:
            if None in row or not all(row.values()):
                raise ValueError(f"Incomplete Hindi training row {reader.line_num}")
            if any(script_form(row[key]) != key for key in HINDI_FORMS):
                raise ValueError(f"Wrong script in Hindi training row {reader.line_num}")
            yield row["category"], tuple(clean_text(row[key]) for key in HINDI_FORMS)


def load_training():
    examples = {}
    with (ROOT / "personal_finance_dataset_8000_extended.csv").open() as file:
        rows = list(csv.DictReader(file))
    for row in rows:
        if row["Description"].casefold() == "credit card bill payment":
            continue  # Paying a card balance is a transfer, not a utility purchase.
        label = CORRECTIONS.get(row["Description"], LABELS.get(row["Category"], row["Category"]))
        normalized = clean_text(row["Description"])
        if normalized in examples and examples[normalized] != label:
            raise ValueError("Conflicting normalized labels in the legacy source")
        examples[normalized] = label
    for name in ("category_examples", "everyday_expenses", "additional_categories", "purchase_context",
                 "merchant_context", "statement_merchants"):
        file = ROOT / "data" / f"{name}.json"
        for label, texts in json.loads(file.read_text()).items():
            for text in texts:
                normalized = clean_text(text)
                if not normalized or (normalized in examples and examples[normalized] != label):
                    raise ValueError(f"Empty or conflicting example in {file.name}: {text!r}")
                examples[normalized] = label
    labels = set(examples.values())
    for label, variants in hindi_groups():
        if label not in labels:
            raise ValueError(f"Unknown category in Hindi dataset: {label}")
        for text in variants:
            if not text or examples.setdefault(text, label) != label:
                raise ValueError(f"Empty or conflicting Hindi training example: {text!r}")
    return examples, len(rows)
