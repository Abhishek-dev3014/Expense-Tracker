# Category training data sources

## December 2026 local model

The [v6 model](../MODEL_CARD.md) uses the original CSV, authored JSON examples
and [Hindi expense groups](../data/hindi_expenses.tsv). No personal records, audio
or previously trained translation models are used. Each of the 18 purposes has
24 groups of three phrasings. They are related examples of a purchase purpose
and can differ in detail. The three columns represent Devanagari, Latin letters
and mixed-script text. Add new groups as UTF-8 tab-separated rows and keep the
category spelling consistent with the existing labels.

[Google Research's Dakshina](https://research.google/pubs/processing-south-asian-languages-written-in-the-latin-script-the-dakshina-dataset/)
uses native and Romanized sentences. [AI4Bharat's Aksharantar](https://aclanthology.org/2023.findings-emnlp.4/)
studies word pairs across scripts. These projects informed the paired examples and
[spelling variants](../hindi.py). FinTrack uses its own examples and word list.
No data from either project was imported.

V6 keeps v5 training data unchanged. [Domain terms](../concepts.py) supply
shared input features. Keep those terms independent of test answers. The
[additional authored notes](../tests/fixtures/field_notes.json) include 72
purchases and 12 ambiguous or credit cases. They are reserved for evaluation.

The trainer validates script columns and labels, deduplicates normalized descriptions
and rejects overlaps with all regression fixtures. The [grouping code](groups.py)
binds variants to one fold even when another source has an identical rendering.
The candidate experiment additionally quarantines families with conflicting labels.
For example, phone and phone bill can share a family when generic words are removed.
The main trainer keeps these distinct descriptions in the same fold.

The public CSVs below are evaluation inputs only for v5 and v6. The public check takes
one representative per unambiguous family, drops credits and training families and
uses the compatible mappings below plus Insurance. It skips broad or incompatible
source labels. Both datasets were inspected during development. Compare versions on
the same selected rows because normalization affects which families are included.

## October 2026 candidate experiment

This experiment uses synthetic/curated descriptions, not customer financial records.
Pinned revisions and SHA-256 checksums live in `corpus.py`; `fetch_sources.py` retrieves
only CSV data, not executable source or pre-trained pickle files. The source authors
label both external datasets MIT. Retain their attribution and review the original
license terms when redistributing extracts. Raw downloads and candidate artifacts
are gitignored; this repository adds importer code and aggregate evaluation results.

| Source and author | Revision | Raw rows inspected | Decision |
| --- | --- | ---: | --- |
| [US bank transaction categories v2 — DoDataThings](https://huggingface.co/datasets/DoDataThings/us-bank-transaction-categories-v2) | `3e8d052cb7b362fb1a04b6064d2331982553ea56` | 68,000 | Use debit descriptions for nine compatible labels. Exclude Shopping (combines clothing/electronics), subscriptions with unknown purpose, transfers, income, fees, insurance, mortgage and personal care. |
| [Indian transaction categorization synthetic — Sumeetgpt](https://huggingface.co/datasets/Sumeetgpt/indian-transaction-categorization-synthetic) | `3d999ade82265b95f66db004f967cc3219009df6` | 970 | Use nine compatible labels. Exclude broad shopping/clothing, mortgage/rent, investments, income and ambiguous transport labels containing railway/airline evidence. |
| FinTrack existing CSV and authored seed examples | repository version | 8,500 repeated CSV rows + seed examples | 651 distinct normalized descriptions before combining sources; retain the existing explicit label corrections. |

The first import selects at most 600 template families per category per source,
using a fixed hash order rather than input order. It quarantines five records with
cross-source text/family label conflicts. The combined corpus contains **5,481**
distinct descriptions. Exact and highly similar narration families remain in one
split. Source filtering is an engineering audit, not individual human verification
of every label. Synthetic bank-name/person-name noise is not evidence of customer
coverage. Do not relabel unsupported categories simply to increase row counts.

## Inspected but not used

- [FinEE — Ranjit0034](https://huggingface.co/datasets/Ranjit0034/finee-dataset),
  Apache-2.0, revision `1ba5f56f22ee8fa28bbb77eac367dad9e078d877`:
  inspected 137,267 training messages. It primarily repeats SMS templates and
  extracts entities rather than labeling short expense purposes. In the inspected
  training file, Food had just two distinct merchant names and Transport four.
  Adding every message would inflate volume and change the task; not used.
- [Mitul Shah transaction categorization](https://huggingface.co/datasets/mitulshah/transaction-categorization):
  its card advertises millions of rows, but combines several FinTrack categories
  and requires agreeing to share Hugging Face account information. No access
  agreement was accepted and no gated files were downloaded.

None of these datasets contains users' confirmed **Good for me / Fine / Could
improve** judgments. They must never be used as ground truth for personal ratings.
