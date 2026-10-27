# Category training data sources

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
