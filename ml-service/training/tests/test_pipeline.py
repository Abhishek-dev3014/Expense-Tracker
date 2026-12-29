import tempfile
from collections import Counter
from pathlib import Path
import unittest

from training.corpus import Record, family, load_corpus
from training.groups import cluster_families, folds, split
from train import features, fixture, load_training
from text_processing import clean_text
from training.metrics import metrics, quality_gate
from training.benchmark import excluded_hashes, load_rows
from training.corpus import fingerprint
from training.seed import FIXTURES, HINDI_FORMS, hindi_groups, training_hash


class TrainingPipelineTests(unittest.TestCase):
    def test_amount_reference_and_case_variants_share_family(self):
        self.assertEqual(family('[debit] NETFLIX #12345'), family('[debit] Netflix #98765'))
        self.assertEqual(family('PAYPAL INST XFER NETFLIX WEB ID: PAYPALSI43'), family('Netflix'))
        self.assertNotEqual(family('Uber ride'), family('milk vegetables'))

    def test_grouped_split_keeps_repeated_templates_together(self):
        rows = [Record(f'item {label} {i}', label, 'test', f'{label}-{i // 2}')
                for label in ['Food', 'Grocery'] for i in range(40)]
        parts = split(rows)
        self.assertEqual(sum(map(len, parts)), len(rows))
        for a, b in [(0, 1), (0, 2), (1, 2)]:
            self.assertFalse({r.group for r in parts[a]} & {r.group for r in parts[b]})

    def test_similar_families_cluster_without_labels(self):
        rows = [Record('Netflix', 'Entertainment', 'a', 'netflix premium subscription'),
                Record('Netflix!', 'Other', 'b', 'netflix premium subscriptions'),
                Record('rent', 'Rent', 'a', 'apartment rental')]
        grouped = cluster_families(rows)
        self.assertEqual(grouped[0].group, grouped[1].group)
        self.assertNotEqual(grouped[0].group, grouped[2].group)

    def test_abstentions_are_misses_and_missing_classes_fail_gate(self):
        result = metrics(['Food', 'Grocery'], ['Food', 'General'], ['Food', 'Grocery'])
        self.assertEqual(result['accuracy'], .5)
        self.assertEqual(result['coverage'], .5)
        self.assertEqual(result['accepted_accuracy'], 1)
        self.assertEqual(result['macro_recall'], .5)
        self.assertFalse(quality_gate(result))
        result = metrics(['Food'] * 50, ['Food'] * 50, ['Food', 'Grocery'])
        self.assertFalse(quality_gate(result))
        self.assertIsNone(metrics([], [], ['Food'])['accuracy'])

    def test_customer_benchmark_rejects_training_overlap_and_missing_consent(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, 'reviews.csv')
            path.write_text('description,category,consented\nMilk,Grocery,true\n')
            with self.assertRaisesRegex(ValueError, 'overlapping'):
                load_rows(path, ['Grocery'], {fingerprint('milk')})
            path.write_text('description,category,consented\nMilk,Grocery,false\n')
            with self.assertRaisesRegex(ValueError, 'Unconfirmed'):
                load_rows(path, ['Grocery'], set())
            path.write_text('description,category,consented\n')
            with self.assertRaisesRegex(ValueError, 'actual confirmed'):
                load_rows(path, ['Grocery'], set())

    def test_training_has_no_normalized_regression_overlap_or_empty_evidence(self):
        examples, _ = load_training()
        analyzer = dict(features().transformer_list)["word"].build_analyzer()
        self.assertEqual([], [text for text in examples if not analyzer(text)])
        self.assertEqual([], [text for text in examples if clean_text(text) != text])
        for name in FIXTURES:
            texts, labels = fixture(name, examples)
            self.assertTrue(set(map(clean_text, texts)).isdisjoint(examples))
            self.assertIn("General", labels)

    def test_all_cross_validation_groups_are_evaluated_exactly_once(self):
        rows = [Record(str(i), "A" if i < 20 else "B", "seed", str(i // 2)) for i in range(40)]
        seen = []
        for train, test in folds(rows):
            seen.extend(test)
            self.assertTrue({rows[i].group for i in train}.isdisjoint(rows[i].group for i in test))
        self.assertEqual(sorted(seen), list(range(len(rows))))

    def test_hindi_variants_are_balanced_and_cannot_cross_folds(self):
        examples, _ = load_training()
        groups = list(hindi_groups())
        self.assertEqual(len(set(groups)), len(groups))
        counts = Counter(label for label, _ in groups)
        self.assertEqual(set(counts), set(examples.values()))
        self.assertGreaterEqual(min(counts.values()), 24)
        for i, script in enumerate(HINDI_FORMS):
            self.assertEqual(len({variants[i] for _, variants in groups}), len(groups), script)
        records = cluster_families([
            Record(text, label, "seed", family(text) or text) for text, label in sorted(examples.items())
        ])
        held_out = {records[i].text: fold for fold, (_, test) in enumerate(folds(records)) for i in test}
        for label, variants in groups:
            self.assertEqual(len(variants), len(HINDI_FORMS))
            self.assertEqual({examples[t] for t in variants}, {label})
            self.assertEqual(len({held_out[t] for t in variants}), 1)

    def test_benchmark_excludes_local_training_and_regression_examples(self):
        examples, _ = load_training()
        used = excluded_hashes(None, {"training_sha256": training_hash(examples)})
        self.assertIn(fingerprint(clean_text("haircut")), used)
        self.assertIn(fingerprint(clean_text("दोपहर का खाना")), used)
        with self.assertRaisesRegex(ValueError, "no longer match"):
            excluded_hashes(None, {"training_sha256": "unknown"})

    def test_source_checksum_is_required(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'us.csv').write_text('description,category\nwrong,Food\n')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                load_corpus(directory)

if __name__ == '__main__':
    unittest.main()
