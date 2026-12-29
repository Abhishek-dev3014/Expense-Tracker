# FinTrack measurable ML improvements

The [December 2026 model card](../ml-service/MODEL_CARD.md) documents the local
18-category v6 model, its grouped evaluation and the remaining release checks.
The v3 results below describe the October 2026 experiment.

## Two different learning problems

```mermaid
flowchart LR
  D[Expense description] --> P[Explicit category or saved personal rule]
  P --> C[Word, character and concept classifier]
  C --> Q{Enough evidence?}
  Q -->|yes| S[Suggested category]
  Q -->|no| R[Ask for review]
  U[User-confirmed personal ratings] --> H[That account's prior history only]
  H --> K[Personal nearest-neighbour classifier]
  K --> V[Suggested personal rating]
  V --> A[User accepts or corrects]
  A --> U
```

Category predicts purchase purpose. Personal value predicts a user's own review,
not universal financial or nutritional goodness. The existing APIs maintain this
separation. Explicit choices stay authoritative; predictions do not silently
become training labels. The personal classifier is already an instance-based
learning model; adding another customer's preferences would teach the wrong task.

## Local Hindi category model

The local trainer evaluates all five held-out folds before refitting the full
dataset. It reports per-script suggestions and correct predictions alongside
overall accuracy and coverage. Normalization is shared by the HTTP service,
training and evaluation. A [separate regression suite](../ml-service/tests/fixtures/hindi_expenses.json)
also checks ambiguous payments and credits. The [data guide](../ml-service/training/DATA_SOURCES.md)
explains how to add a purchase group. No microphone or account data is needed.

## Category candidate pipeline

1. Fetch pinned public CSV revisions and verify SHA-256. See
   [source audit](../ml-service/training/DATA_SOURCES.md).
2. Keep compatible labels, deduplicate narration families, and quarantine conflicts.
3. Reserve the original, Indian, Hindi and field note fixtures. Check that none
   of their normalized descriptions appears in the data used to fit the model.
4. Link Devanagari, Romanized Hindi and mixed-script variants of each purchase.
   Cluster exact and similar template families (character TF-IDF cosine ≥0.85)
   before splitting. Fit prediction vectorizers only on training data.
5. Use five stratified group folds: three train, one validation, one test. Record
   hashes, source, category and group membership in a split manifest. Clustering
   reduces leakage; it does not establish merchant-disjoint or user-disjoint data.
6. Train balanced logistic regression over word unigram/bigram and character
   3–5-gram TF-IDF plus binary purchase concepts. Select regularization and abstention thresholds using validation
   macro F1 only. Nine predeclared combinations are evaluated.
7. Evaluate the exact candidate on the untouched grouped test. Report accuracy,
   macro precision/recall/F1, per-category metrics, confusion matrix, coverage,
   accepted-prediction accuracy, an approximate Wilson accuracy interval, and
   source slices. Related rows can remain correlated, so the interval is descriptive.
8. Write a new isolated candidate directory; never overwrite serving artifacts.
   Offline gate requires ≥90% accuracy, macro precision/recall/F1 and coverage, plus
   at least 20 test cases per class. Customer validation and service regressions
   are required separately before any deployment. Scores are not calibrated probabilities.

### First experiment

5,481 unique descriptions; 3,287 training, 1,096 validation, 1,098 test.

| Metric | Grouped synthetic/seed test |
| --- | ---: |
| Accuracy, abstentions counted as misses | 91.17% |
| Macro precision | 91.89% |
| Macro recall | 83.04% |
| Macro F1 | 86.84% |
| Coverage (receives a category) | 95.26% |

**Gate failed.** Shopping recall is 22.2% on only nine test cases. Clothing has
14 and Electronics 12 test examples; Rent has 19. The known 82-example regression
suite scores 92.7%, versus the serving model's recorded 98.8%. These are different
benchmarks from the old 20% split; do not claim a direct 73% →91% improvement.
A larger corpus alone has not established a better production model.
The isolated HTTP test run also failed one of seven tests: `Netflix subscription`
abstained as General. This is an additional release blocker, not a test to weaken.

The v4 data adds purpose-specific shopping, clothing, electronics and rental examples. Never repeatedly tune against this experiment's test set to
claim an independent result. Treat it as a development benchmark after inspecting
errors, and obtain a new locked customer test cohort for a release claim.

Report: [category-v3-first.json](../ml-service/evaluation/results/category-v3-first.json).
Candidate is local at `ml-service/training/runs/category-v3-first/`. It is not deployed.
The first run used Python 3.13.9 / scikit-learn 1.8.0; the production Linux Python
3.11 runtime must also be verified before promoting any future candidate.

## Run training locally

```sh
cd ml-service
python3 -m venv .venv-training
.venv-training/bin/pip install -r requirements-training.txt
.venv-training/bin/python -m training.fetch_sources --output training/raw
.venv-training/bin/python -m training.candidate \
  --raw-dir training/raw --output training/runs/my-new-candidate
.venv-training/bin/python -m unittest discover -s training/tests -v
```

The downloader uses verified HTTPS and pinned hashes. The training process can run
offline after fetching. Run `python train.py` to rebuild the local v6 model from authored examples.
Use the candidate command for isolated experiments with external sources.

## Personal-rating evaluation

`PersonalValueEvaluation` invokes the actual Java `PersonalValueClassifier`, not a
Python approximation. It replays each user's reviews chronologically using only
the 300 most recent strictly earlier reviews. Same-time reviews cannot teach each
other, no transaction can predict itself, and users never share training history.
Inputs require explicit evaluation consent. Predictions are evaluated before new
confirmed reviews enter subsequent history. No database access is performed.

Reports include overall and new/repeated-description metrics, all three ratings,
coverage, and accepted accuracy. Abstentions count as misses in overall accuracy.
The target gate also requires at least 30 evaluation examples for each rating.
The reports intentionally contain no user IDs or descriptions. The runner evaluates
learning alone; personal rules and the optional food guide are not included.

**No real personal-rating accuracy has been measured yet.** Public category data
cannot supply these labels. Correctness tests exercise isolation and chronology,
not real-world performance. Keep collecting user-confirmed choices with opt-in.
Use the immutable review history at the time each choice was made; a current
snapshot after edits/deletions cannot reconstruct past behavior exactly.

## What data you can provide

Start with a small review batch to validate the format, then expand with consenting
students and salaried users. Do not paste bank statements, account numbers, tokens,
UPI handles, names or passwords into chat or Git. Keep de-identified files under
the ignored `ml-service/evaluation/private-data/` directory.

**Categories:** copy `evaluation/category-benchmark-template.csv`; fill descriptions,
one of the 18 model category labels, and `consented=true` only with actual
permission. Aim initially for at least 100 genuinely different descriptions per
category. Lock a separate untouched benchmark before model selection. More rows
are not proof of 90%; inspect confidence intervals, coverage and subgroup results.

```csv
description,category,consented
cab to office,Transport,true
```

Do not reuse this demonstration as evaluation evidence. The benchmark rejects
exact duplicates and overlap with any candidate development split. It does not
replace review of semantic similarity and representative sampling.

```sh
cd ml-service
.venv-training/bin/python -m training.benchmark \
  --model training/runs/my-new-candidate \
  --csv evaluation/private-data/categories.csv \
  --output evaluation/reports/categories.json
```

**Personal ratings:** copy `evaluation/personal-reviews-template.json` and supply
an array with pseudonymous user IDs, distinct transaction IDs, short descriptions,
confirmed `good`, `fine`, or `improve` labels, UTC review timestamps, and consent.
Collect real ratings; do not force equal labels or mark ice cream bad automatically.
Keep at least several weeks of earlier history and a later period for testing.

```json
[{"userId":"participant-01","transactionId":"example-01",
  "description":"milk","value":"good",
  "reviewedAt":"2026-10-27T09:00:00Z","consented":true}]
```

Run with Java 21 after filling your file (choose the test date before inspecting results):

```sh
cd backend
./mvnw -B -ntp test-compile dependency:build-classpath \
  -Dmdep.outputFile=target/evaluation-classpath.txt
java -cp "target/test-classes:target/classes:$(cat target/evaluation-classpath.txt)" \
  com.expensetracker.evaluation.PersonalValueEvaluation \
  ../ml-service/evaluation/private-data/personal.json \
  2026-11-15T00:00:00Z ../ml-service/evaluation/reports/personal.json
```

Create the report directory first. Empty templates intentionally fail validation;
we cannot manufacture a meaningful personal accuracy score without actual reviews.

## Release architecture

Training is offline and separate from FastAPI inference. The candidate keeps the
existing prediction response contract and small CPU-friendly artifact format.
The Java backend continues to own authentication, account-local preferences and
personal ratings. No new model endpoint, cross-account training job, database
migration or customer-data export is introduced.

Before release: a locked customer benchmark passes the agreed metrics and minimum
support; unknown-input and API regressions pass; test the exact Python 3.11 bundle;
record library/artifact hashes and version; review results; deploy that artifact
with rollback to the previous version. Monitor category correction and abstention
rates with explicit consent. Never silently retrain from the model's own guesses.
