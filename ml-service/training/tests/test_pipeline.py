import tempfile
from pathlib import Path
import unittest

from training.corpus import Record, family, load_corpus
from training.candidate import cluster_families, split
from training.metrics import metrics, quality_gate
from training.benchmark import load_rows
from training.corpus import fingerprint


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

    def test_source_checksum_is_required(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'us.csv').write_text('description,category\nwrong,Food\n')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                load_corpus(directory)

if __name__ == '__main__':
    unittest.main()
