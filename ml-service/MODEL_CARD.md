# FinTrack expense categorization v7

Version **2026-12-30-v7** adds 77 unique normalized examples from
[authored merchant descriptions](data/statement_merchants.json). It expands
recognizable shortened phrases before vectorization and keeps product details.
For example, an Instamart payment can still be Electronics when it describes
a USB cable. Generic payment processors, ambiguous names and reversals can
trigger review. No private bank records or account identifiers were used for fitting.
Merchant aliases include the operators identified by
[BookMyShow](https://in.bookmyshow.com/terms-and-conditions) and
[ixigo](https://www.ixigo.com/about/terms-of-use).

| Development check | v6 | v7 |
| --- | ---: | ---: |
| Grouped five-fold correct, reviews counted as misses | 3,421 / 3,718 | 3,504 / 3,795 |
| Full synthetic Indian statement titles, correct among suggestions | 272 / 279 | 272 / 279 |
| Full synthetic Indian statement titles, correct among preselected | 212 / 217 | 212 / 217 |
| Titles clipped at 14 characters, correct among all affected rows | 142 / 198 | 147 / 198 |
| Titles clipped at 14 characters, correct among preselected | 119 / 125 | 123 / 127 |

Both statement evaluations used the same 293 synthetic examples. The clipping
stress test cuts only titles longer than the limit after web parsing. Reproduce
it with `python -m training.statement_benchmark --raw-dir training/raw --clip 14`.
The grouped training data and fold assignments changed. The grouped accuracy of
92.3% and the clipping check are development estimates. Neither measures the
accuracy of a customer's statement. All 216 authored Hindi, Romanized and mixed
purchase checks passed, with all 24 ambiguous or credit cases held for review.
Grouped results are in [the model metadata](model_artifacts/metadata.json).

## Previous v6 baseline

The local model `2026-12-29-v6` suggests one of 18 purchase purposes or asks for review.
It supports typed expenses, transcribed Quick Add descriptions and CSV imports. It
does not process audio, infer income or learn from users' private records.
**The local grouped check passed at 92.0%.** The live release is separate.
No customer-confirmed benchmark was available. Speech results are measured
[separately](../docs/quick-add.md#fast-speech-check).

## Improving accuracy with the same data

Replaying v5 yielded 2,867 correct purchases, 189 incorrect suggestions and
662 reviews. Among these 3,718 notes, 350 had no recognized whole word.
Accepting every top-ranked answer would have reached only 85.8%. V6 keeps
the evidence requirement, minimum score of 0.35 and winning margin of 0.10.

[Research on descriptions for text classification](https://aclanthology.org/2023.emnlp-main.853/)
motivated enriching short descriptions. FinTrack uses its own lightweight
[34 groups of related terms](concepts.py). For example, dhaba and cafeteria share
a meal feature. A vet visit can supply both animal and healthcare evidence.
The classifier learns how much to weight these features against words and
spelling patterns. No term directly assigns an output category.

We compared four configurations on folds 1–4, leaving fold 0 out of feature
selection. The word, character and concept weights are 1.4, 1.0 and 1.6.
Development included inspecting frequent uncovered terms on those four folds.
After the first evaluation we tightened transfer handling and required context
for "Ram" and "local" based on separate payment checks. That reduced the grouped
score from 92.1% to 92.0% while removing two false positives. The final
human-authored vocabulary is fixed across folds, so the full grouped score
is a development estimate. Fold 0 scored **674/744 (90.6%)**. It comes from
the same authored corpus and was used in earlier versions. It cannot establish
accuracy for real users. The refitted model got all 72 purchase labels in the
[additional authored notes](tests/fixtures/field_notes.json) and sent 12 ambiguous
or credit notes to review. They share domain vocabulary with development data.

## Purchase purposes

[Monarch](https://help.monarch.com/hc/en-us/articles/360048883851-Default-Categories)
lets people correct suggested categories and define rules. [Copilot](https://help.copilot.money/en/articles/8182433-copilot-intelligence-for-spending)
uses reviewed transactions to personalize suggestions. [Plaid Enrich](https://plaid.com/docs/api/products/enrich/)
distinguishes merchant details, transaction purpose and confidence. FinTrack keeps
the user's explicit choice first, followed by their saved description rule and then
the shared classifier. It sends only descriptions to the model. No third-party
categorization service, account history export or automatic retraining was added.

The existing purposes are Food, Grocery, Transport, Travel, Shopping, Clothing,
Electronics, Utilities, Rent, Health, Education and Entertainment. Local fares remain
Transport. Long-distance rail reservations and flights are Travel. Groceries are
separate from prepared meals. A streaming renewal remains Entertainment.

| New purpose | Example | Boundary |
| --- | --- | --- |
| Personal Care | Haircut at salon | Beauty merchandise remains Shopping |
| Pets | Vet appointment | Human medical care remains Health |
| Insurance | Health insurance renewal | Doctor consultations stay in Health |
| Home Services | Plumber visit | Housing society dues stay in Rent |
| Donations | Temple offering | Personal presents stay in Shopping |
| Bank Fees | ATM withdrawal fee | A withdrawal alone has no fee evidence |

The legacy CSV has 8,500 rows but only 173 distinct raw descriptions. Credit card
repayments were excluded from utility examples. The [authored examples](data/)
bring the total to **3,718 unique normalized descriptions**, with 166–255 per
category, up from 2,546 in the local v4 model. The six new defaults also appear
in Quick Add, forms, category rules and ledger filters. Existing transactions are unchanged.

## Hindi and Hinglish

[The multilingual dataset](data/hindi_expenses.tsv) contains 432 groups of related
purchases, 24 for each category. Each group has one Devanagari note, one in
Romanized Hindi and one mixing scripts. The 1,296 phrasings yield 1,288 unique
normalized descriptions before merging them with earlier sources. The trainer
counts each normalized string once and rejects label conflicts.

The [shared vocabulary](hindi.py) folds common spelling variants and recognizes
phrases before replacing words. For example, पानी पूरी is Food and पानी का बिल
is Utilities. किराया can mean a fare or housing rent. The model sees the surrounding
words. The original description remains editable. Quick Add checks for refunds,
credits and totals before making drafts. Speech recognition happens in the browser,
so the measurements below cover text after transcription.

## Evidence and limits

The [Hindi regression suite](tests/fixtures/hindi_expenses.json) informs development.
The trainer rejects normalized matches between regression and training descriptions.

| Authored regression check | v5 correct | v6 correct |
| --- | ---: | ---: |
| Devanagari purchases | 72 / 72 | 72 / 72 |
| Romanized Hindi purchases | 72 / 72 | 72 / 72 |
| Mixed-script purchases | 72 / 72 | 72 / 72 |
| Ambiguous or credit cases sent for review | 24 / 24 | 24 / 24 |
| [India purchases](tests/fixtures/india_expenses.json) across 18 categories | 179 / 180 | 179 / 180 |
| India cases requiring review | 20 / 20 | 20 / 20 |
| [Original checks](tests/fixtures/evaluation.json) including ten review cases | 82 / 82 | 82 / 82 |

### Purchases from held-out families

For a harder [five-fold check](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.StratifiedGroupKFold.html),
the trainer keeps all three versions of each purchase, shared templates and similar
families together. It fits each vectorizer and classifier separately in each training partition. Each normalized description
receives one prediction while its family is held out. The final local model is then
refitted on all examples.

| Source | v5 accuracy | v6 correct / evaluated | v6 accuracy | v6 suggested |
| --- | ---: | ---: | ---: | ---: |
| Devanagari | 75.7% | 412 / 432 | 95.4% | 427 |
| Romanized Hindi | 77.3% | 400 / 432 | 92.6% | 414 |
| Mixed script | 82.6% | 411 / 432 | 95.1% | 422 |
| All unique descriptions | 77.1% | 3,421 / 3,718 | 92.0% | 3,540 |

The first three rows count each source column. Equivalent normalized phrasings
share one prediction. The last row includes all sources and counts unique inputs.
V5 and v6 have identical training and fold assignment hashes. Reviews count
as misses. V6 produced 119 wrong suggestions and 178 reviews. Coverage reached
95.2%, accuracy among suggestions 96.6%, macro precision 96.7%, macro recall
92.1% and macro F1 94.3%. Utilities (83.6% recall), Shopping (86.5%),
Home Services (87.2%) and Clothing (89.5%) still fall below 90% recall.

### Synthetic bank descriptions

Both models used identical exclusions and rows from
[two pinned synthetic sources](training/DATA_SOURCES.md). Merchants can recur across families.

| Source | v5 correct | v6 correct | v6 suggested |
| --- | ---: | ---: | ---: |
| India | 268 / 293 | 272 / 293 | 279 / 293 |
| US | 1,995 / 5,524 | 2,142 / 5,524 | 2,771 / 5,524 |

Accuracy reached 92.8% for Indian narrations and only 38.8% for US narrations.
The [release criteria](../docs/ml-quality-architecture.md) require at least 90%
accuracy, coverage, macro precision, recall and F1 on grouped data, followed by
a separate consented customer benchmark. Only the grouped gate has passed.
Keep review enabled and avoid bulk reclassification.

## Reproduction

From `ml-service`, in a virtual environment with the pinned training dependencies,
use the commands below. `train.py` rebuilds the local bundle after cross-validation.
It rejects exact normalized overlap with all four regression fixtures. The public check
uses the two CSVs for evaluation only. Their separate use in older candidate experiments
makes these sources unsuitable as a fresh independent release test.

```sh
python -m pip install -r requirements-training.txt
python train.py
python -m unittest discover -s training/tests -v
python -m training.fetch_sources --output training/raw
python -m training.public_benchmark --raw-dir training/raw
```

Word and character TF-IDF plus binary concept features feed balanced
logistic regression. Normalization preserves Hindi combining marks and translates
common short terms inside longer phrases. Whole-word or concept evidence, a score of at least
0.35 and a winning margin of at least 0.10 are required. Scores are uncalibrated.
Explicit credits, refunds and unsupported bank charges request review. `General`
has zero confidence and `needs_review=true`. Per-class results, confusion matrices
and checksums are in [metadata.json](model_artifacts/metadata.json).

The training run used Python 3.13.9 and scikit-learn 1.8.0. The Linux Python 3.11
serving runtime uses the same scikit-learn version. Check it from the repository root.

```sh
docker build --platform linux/amd64 -t fintrack-ai:test ml-service
docker run --rm --platform linux/amd64 --network none \
  -v "$PWD/ml-service/tests:/tests:ro" -e FINTRACK_BUNDLE=/app \
  fintrack-ai:test python3 -m unittest discover -s /tests -v
```

`POST /predict` accepts `{"text":"uber travel"}`. `POST /predict/batch` accepts up
to 1,000 `texts` and preserves order. Both require `X-API-Key` when configured.
The Spring API handles personal rules, custom categories and fallback when the ML
service is unavailable. When releasing a new taxonomy, deploy category support
in the API before enabling new predictions. Older Quick Add clients can review
server-provided choices, while older APIs map unfamiliar labels to General.
