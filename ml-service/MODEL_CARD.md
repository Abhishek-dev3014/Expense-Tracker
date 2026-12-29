# FinTrack expense categorization v5

The local model `2026-12-29-v5` suggests one of 18 purchase purposes or asks for review.
It supports typed expenses, transcribed Quick Add descriptions and CSV imports. It
does not process audio, infer income or learn from users' private records.
The live release remains separate. **The grouped quality target is unmet.**

## What changed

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

The [Hindi regression suite](tests/fixtures/hindi_expenses.json) was written before
training. Both local versions received the same raw text with their own preprocessing.
The examples informed development. They share vocabulary with the training set,
although no normalized evaluation description is in the v5 training input.

| Authored regression check | v4 correct | v5 correct |
| --- | ---: | ---: |
| Devanagari purchases | 49 / 72 | 72 / 72 |
| Romanized Hindi purchases | 43 / 72 | 72 / 72 |
| Mixed-script purchases | 68 / 72 | 72 / 72 |
| Ambiguous or credit cases sent for review | 19 / 24 | 24 / 24 |
| [India purchases](tests/fixtures/india_expenses.json) across 18 categories | 175 / 180 | 179 / 180 |
| India cases requiring review | 20 / 20 | 20 / 20 |
| [Original checks](tests/fixtures/evaluation.json) including ten review cases | 82 / 82 | 82 / 82 |

### Purchases from held-out families

For a harder [five-fold check](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.StratifiedGroupKFold.html),
the trainer keeps all three versions of each purchase, shared templates and similar
families together. It learns the prediction vocabulary, feature weights and
classifier separately in each training partition. Each normalized description
receives one prediction while its family is held out. The final local model is then
refitted on all examples.

| Source | Correct / evaluated | Suggested | Accuracy including misses for reviews | Correct among suggestions |
| --- | ---: | ---: | ---: | ---: |
| Devanagari | 327 / 432 | 355 | 75.7% | 92.1% |
| Romanized Hindi | 334 / 432 | 356 | 77.3% | 93.8% |
| Mixed script | 357 / 432 | 375 | 82.6% | 95.2% |
| All unique training descriptions | 2,867 / 3,718 | 3,056 | 77.1% | 93.8% |

The first three rows count phrasings in each source column. When two phrasings
normalize identically they share a prediction. The final row counts unique inputs
from all sources. Overall coverage was 82.2%, macro precision 93.8%, macro recall
77.5% and macro F1 84.6%. Shopping recall was 57.2%. One India regression still
confuses a vet consultation with human healthcare.

### Synthetic bank descriptions

The model also has limits outside short purchase notes. Both versions were scored
on the same rows from [two pinned synthetic sources](training/DATA_SOURCES.md),
using v5 family selection and exclusions. This selection differs from the earlier
v4 report. Merchants can recur across families.

| Source | v4 correct | v5 correct | v5 suggested |
| --- | ---: | ---: | ---: |
| India | 269 / 293 | 268 / 293 | 271 / 293 |
| US | 2,042 / 5,524 | 1,995 / 5,524 | 2,639 / 5,524 |

Both public checks declined slightly. All results are development measurements.
The [release criteria](../docs/ml-quality-architecture.md) require at least 90%
accuracy, coverage, macro precision, recall and F1, plus a separate consented
customer benchmark. The grouped check falls short and no customer benchmark
was available. Keep review enabled and avoid bulk reclassification.

## Reproduction

From `ml-service`, in a virtual environment with the pinned training dependencies,
use the commands below. `train.py` rebuilds the local bundle after cross-validation.
It rejects exact normalized overlap with all three regression fixtures. The public check
uses the two CSVs for evaluation only. Their separate use in older candidate experiments
makes these sources unsuitable as a fresh independent release test.

```sh
python -m pip install -r requirements-training.txt
python train.py
python -m unittest discover -s training/tests -v
python -m training.fetch_sources --output training/raw
python -m training.public_benchmark --raw-dir training/raw
```

Word unigrams and bigrams and character 3–5 gram TF-IDF features feed balanced
logistic regression. Normalization preserves Hindi combining marks and translates
common short terms inside longer phrases. Known word evidence, a score of at least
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
