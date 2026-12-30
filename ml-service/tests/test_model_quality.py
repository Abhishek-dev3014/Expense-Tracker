"""Regression checks against the exact artifacts shipped in Docker."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import sys
import unittest

ROOT = Path(os.environ.get("FINTRACK_BUNDLE", Path(__file__).resolve().parents[1]))
sys.path[:0] = [str(ROOT), str(ROOT / "vendor")]
import joblib  # noqa: E402
from categorization import categorize  # noqa: E402
from concepts import purchase_concepts  # noqa: E402
from hindi import script_form  # noqa: E402
from text_processing import clean_text  # noqa: E402


class ModelQualityTests(unittest.TestCase):
    def test_statement_merchant_qualifiers_and_payment_boundaries(self):
        artifacts = ROOT / "model_artifacts"
        examples = {
            "Grocery": ["SWIGGY INSTAM", "Swiggy Instamar", "Corner Supermark", "Amazon Pay Grocery",
                        "makkhan aur bread"],
            "Food": ["Swiggy", "Saffron Biriyan", "Town Square Wok", "Evening Tiffins", "Morning Cakes", "Hill Resto"],
            "Travel": ["IXIGOTRAINS", "Le Travenues Technology"],
            "Entertainment": ["Big Tree Entert", "Bigtree Entertainment"],
            "Electronics": ["Swiggy Instamart USB cable"],
            "General": ["Swiggy Inst", "Amazon Pay", "Lemon Tree", "Apple Media", "Google Pay",
                        "Makhan Kumar", "UPI/REV/IXIGOTRAIN", "transfer to Swiggy Instamart",
                        "WEB UPI", "Apna Super", "reversed payment to BookMyShow"],
        }
        labels, texts = zip(*[(category, t) for category, group in examples.items() for t in group])
        answers = categorize(joblib.load(artifacts / "vectorizer.pkl"), joblib.load(artifacts / "model.pkl"),
                             texts, json.loads((artifacts / "metadata.json").read_text()))
        for text, label, result in zip(texts, labels, answers, strict=True):
            self.assertEqual(result["predicted_category"], label, text)
            self.assertEqual(result["needs_review"], label == "General", text)
            if label != "General":
                self.assertGreaterEqual(result["confidence"], 0.65, text)

    def test_grouped_target_includes_reviews_and_all_hindi_forms(self):
        meta = json.loads((ROOT / "model_artifacts/metadata.json").read_text())
        self.assertTrue(meta["offline_target_passed"])
        grouped = meta["grouped_cross_validation"]
        folds = meta["fold_scores"]
        self.assertEqual(len(folds), 5)
        self.assertEqual(sum(f["count"] for f in folds), grouped["count"])
        self.assertAlmostEqual(sum(f["correct"] for f in folds) / grouped["count"], grouped["accuracy"])
        self.assertGreater(grouped["accuracy"], 0.90)
        for name, result in meta["hindi_grouped_cross_validation"].items():
            self.assertGreater(result["correct"] / result["count"], 0.90, name)

    def test_field_notes_and_unknowns_against_serving_bundle(self):
        artifacts = ROOT / "model_artifacts"
        meta = json.loads((artifacts / "metadata.json").read_text())
        self.assertEqual(hashlib.sha256((ROOT / "concepts.py").read_bytes()).hexdigest(), meta["concepts_sha256"])
        examples = json.loads((Path(__file__).parent / "fixtures/field_notes.json").read_text())
        negatives = examples.pop("General")
        self.assertEqual(set(examples), set(meta["categories"]))
        vectorizer = joblib.load(artifacts / "vectorizer.pkl")
        model = joblib.load(artifacts / "model.pkl")
        labels, texts = zip(*[(y, t) for y, group in examples.items() for t in group])
        results = categorize(vectorizer, model, texts, meta)
        accuracy = sum(r["predicted_category"] == y for r, y in zip(results, labels, strict=True)) / len(labels)
        self.assertAlmostEqual(accuracy, meta["field_notes"]["overall"]["accuracy"])
        self.assertGreater(accuracy, 0.90)
        for result in categorize(vectorizer, model, negatives, meta):
            self.assertTrue(result["needs_review"])

    def test_concepts_require_whole_tokens_and_keep_competing_evidence(self):
        self.assertEqual(purchase_concepts("supermarketplace"), [])
        self.assertIn("accessories", purchase_concepts("power bank"))
        self.assertIn("animals", purchase_concepts(clean_text("कुत्ते की दवा")))
        self.assertIn("medication", purchase_concepts(clean_text("कुत्ते की दवा")))

    def test_payment_context_does_not_turn_names_into_purchases(self):
        artifacts = ROOT / "model_artifacts"
        notes = ["Ram ko diye", "cash sent to Ram", "payment to local shop", "transfer to Apple",
                 "local train", "laptop RAM upgrade"]
        results = categorize(joblib.load(artifacts / "vectorizer.pkl"),
                             joblib.load(artifacts / "model.pkl"), notes,
                             json.loads((artifacts / "metadata.json").read_text()))
        self.assertEqual([r["predicted_category"] for r in results],
                         ["General"] * 4 + ["Transport", "Electronics"])

    def test_independent_quality_and_abstention(self):
        artifacts = ROOT / "model_artifacts"
        metadata = json.loads((artifacts / "metadata.json").read_text())
        examples = json.loads((Path(__file__).parent / "fixtures/evaluation.json").read_text())
        texts = [text for samples in examples.values() for text in samples]
        expected = [label for label, samples in examples.items() for _ in samples]
        results = categorize(joblib.load(artifacts / "vectorizer.pkl"), joblib.load(artifacts / "model.pkl"), texts, metadata)
        correct = sum(result["predicted_category"] == label for result, label in zip(results, expected))
        self.assertGreaterEqual(correct / len(texts), 0.90)
        self.assertAlmostEqual(correct / len(texts), metadata["independent_curated_evaluation"]["accuracy"])
        for label, result in zip(expected, results):
            if label == "General":
                self.assertTrue(result["needs_review"])
                self.assertEqual(result["confidence"], 0)

    def test_indian_regression_includes_every_category_and_unknowns(self):
        artifacts = ROOT / "model_artifacts"
        metadata = json.loads((artifacts / "metadata.json").read_text())
        for file in ("model.pkl", "vectorizer.pkl"):
            self.assertEqual(hashlib.sha256((artifacts / file).read_bytes()).hexdigest(),
                             metadata["artifact_sha256"][file])
        examples = json.loads((Path(__file__).parent / "fixtures/india_expenses.json").read_text())
        self.assertEqual(set(examples), set(metadata["categories"]) | {"General"})
        vectorizer = joblib.load(artifacts / "vectorizer.pkl")
        model = joblib.load(artifacts / "model.pkl")
        self.assertEqual(list(model.classes_), metadata["categories"])
        correct = count = 0
        for label, texts in examples.items():
            with self.subTest(label=label):
                answers = categorize(vectorizer, model, texts, metadata)
                if label == "General":
                    self.assertTrue(all(answer["needs_review"] for answer in answers))
                    continue
                hits = sum(answer["predicted_category"] == label for answer in answers)
                self.assertGreaterEqual(hits / len(texts), 0.8)
                correct += hits
                count += len(texts)
        self.assertGreaterEqual(correct / count, 0.9)
        self.assertAlmostEqual(correct / count, metadata["india_expenses"]["accuracy"])

    def test_hindi_quality_by_script_and_review_for_non_purchases(self):
        artifacts = ROOT / "model_artifacts"
        meta = json.loads((artifacts / "metadata.json").read_text())
        data = json.loads((Path(__file__).parent / "fixtures/hindi_expenses.json").read_text())
        self.assertEqual(set(data), set(meta["categories"]) | {"General"})
        vectorizer = joblib.load(artifacts / "vectorizer.pkl")
        model = joblib.load(artifacts / "model.pkl")
        negatives = data.pop("General")
        reviews = categorize(vectorizer, model, negatives, meta)
        self.assertGreaterEqual(len(reviews), 24)
        for text, answer in zip(negatives, reviews, strict=True):
            self.assertTrue(answer["needs_review"], text)
            self.assertEqual(answer["confidence"], 0)
        self.assertEqual(meta["hindi_expenses"]["ambiguous_or_credit"],
                         {"count": len(negatives), "abstained": len(negatives)})
        for script in ("devanagari", "romanized", "mixed"):
            with self.subTest(script=script):
                rows = [(label, t) for label, texts in data.items() for t in texts if script_form(t) == script]
                expected, texts = zip(*rows)
                counts = Counter(expected)
                self.assertEqual(set(counts), set(data))
                self.assertGreaterEqual(min(counts.values()), 4)
                results = categorize(vectorizer, model, texts, meta)
                hits = sum(r["predicted_category"] == y for r, y in zip(results, expected, strict=True))
                suggested = sum(not r["needs_review"] for r in results)
                self.assertGreaterEqual(hits / len(rows), 0.90)
                self.assertEqual(meta["hindi_expenses"][script],
                                 {"count": len(rows), "correct": hits, "suggested": suggested})

    def test_hindi_spelling_variants_and_phrase_boundaries(self):
        for terms in [
            ("फ़ोन", "फ़ोन", "फोन", "fone"),
            ("स\u200dब्ज़ियाँ", "सब्जियां", "sabzee", "sabjee"),
            ("चाय", "chai", "chaay"), ("पानी पूरी", "पानीपुरी", "pani puri"),
            ("दवाई", "दवाइयाँ", "davaai"),
        ]:
            self.assertEqual(len({clean_text(t) for t in terms}), 1, terms)
        self.assertEqual(clean_text("pet dard"), "stomach pain")
        self.assertEqual(clean_text("pet food"), "pet food")
        self.assertEqual(clean_text("chaipoint"), "chaipoint")

    def test_normalization_keeps_merchant_words_and_handles_bank_noise(self):
        self.assertEqual(clean_text("UPI/UBER@paytm/123456789"), "uber")
        self.assertEqual(clean_text("POS refuel at terminal"), "refuel at terminal")
        self.assertEqual(clean_text("1mg and Zee5"), "1mg and zee5")
        self.assertEqual(clean_text("मंदिर में दान"), "मंदिर में donation")
        self.assertEqual(clean_text("[debit] UBER 901 MAIN ST BOSTON"), "uber")
        self.assertEqual(clean_text("NETFLIX WEB ID: 12345"), "netflix")
        for text in ("chai at canteen", "SwiggyInstamart", "doodh and sabzi", "ऑटो का किराया",
                     "बैंक का चार्ज", "H&M", "मकान का किराया"):
            self.assertEqual(clean_text(clean_text(text)), clean_text(text))

    def test_short_expense_descriptions_use_the_packaged_model(self):
        artifacts = ROOT / "model_artifacts"
        texts = ["लंच", "ऑटो", "किराना", " Auto ", "chai", "tiffin"]
        results = categorize(joblib.load(artifacts / "vectorizer.pkl"),
                             joblib.load(artifacts / "model.pkl"), texts,
                             json.loads((artifacts / "metadata.json").read_text()))
        self.assertEqual([item["predicted_category"] for item in results],
                         ["Food", "Transport", "Grocery", "Transport", "Food", "Food"])
        self.assertEqual(clean_text("auto parts"), "auto parts")


if __name__ == "__main__":
    unittest.main()
