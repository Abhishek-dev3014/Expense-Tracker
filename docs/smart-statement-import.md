# Smart statement import

**Goal** · Let someone check the exceptions in a bank or UPI statement, see the effect on their journal, and save only the rows they choose. A statement is evidence for a transaction. It cannot by itself establish who owned the other account or what a payment was for.

In **Transactions → Import statement**, open the [fictional CSV](examples/fintrack-statement.csv). Verify the column names and sample values, then choose **Review transactions**. Ready rows start selected. The first view shows flagged payments. Open any row to compare the original text, edit fields and include or skip it. Click a summary count to inspect that group. Check the income, expense and skipped totals before pressing **Import selected**. Close before confirmation to discard the review.

![FinTrack review of eight synthetic records with a refund, a transfer, a duplicate and two records requiring clarification](images/statement-review.png)

### Reviewing repeated names

When several payments have the same normalized name and direction and only the category is uncertain, choose **Review** to see their dates and amounts together. If they all had the same purpose, choose one category and include the group. **Undo** clears that decision before confirmation. Choose **Review separately** for exceptions, or turn off **Group repeated names** for a row-by-row view. Each selected payment keeps its own date, amount and reference.

Use **Remember this exact name** only when the same payee consistently means the same thing. That choice creates a private expense rule on confirmation. A shortened name may refer to more than one recipient. Transfer checks can be shown together for inspection but still need individual inclusion. Duplicate, refund, invalid, future and scanned payments cannot be approved with a group category.

## Product decisions

| Reference | What FinTrack does |
| --- | --- |
| [Monarch CSV import](https://help.monarch.com/hc/en-us/articles/4409682789908-Importing-Transactions-Manually) recommends column names and allows corrections. | Show the detected columns with a sample transaction. Keep date order and payment direction editable. |
| [YNAB file import](https://support.ynab.com/en_us/file-based-import-a-guide-Bkj4Sszyo) compares manually recorded amounts and nearby dates. | Look for matching references, or an exact signed amount plus merchant within two days. FinTrack has one journal per user, so matches require review. No replacement or deletion of existing entries. |
| [Google Pay India](https://support.google.com/pay/india/answer/7430307?hl=en-IN) offers downloadable history for payments through that app. | Accept supported text-based payment lists and bank exports. Watch for overlapping rows across uploads. A payment app export may omit other banking activity. |

## System design

```mermaid
flowchart TB
  subgraph Device["Browser · temporary review"]
    F["Choose a statement"] --> C["CSV / TSV reader"]
    F --> P["PDF.js worker · text coordinates"]
    P -->|No text and user opted in| O["Local Tesseract worker · English word positions"]
    O -->|Require review for every row| M
    C --> M["Confirm columns, date order and INR format"]
    P --> M
    M --> E["Extract merchant and payment direction<br/>Detect risk and digest references"]
    E -->|Incomplete rows stay local| R["Review exceptions and totals"]
  end
  subgraph API["Authenticated Spring API"]
    A["POST import/preview · read only"] --> D["Match ledger and file rows"]
    A --> K["Check personal rules and income labels"]
    K -->|Distinct expense titles| ML["FastAPI · v7 batch classifier"]
    ML --> G["Apply category and score checks"]
    K --> G
    D --> G
    S["POST import/confirm"] --> V["Validate selected fields and categories<br/>Recheck duplicates and request ID"]
  end
  subgraph Storage["MongoDB · user scoped"]
    J[("Transactions")]
    H[("Category rules")]
  end
  E -->|Valid fields only| A
  J --> D
  H --> K
  G -->|Suggestions and match reasons| R
  R -->|Explicit selection| S
  V -->|Insert missing rows| J
  V -->|Optional remembered choices| H
```

The frontend has one review model for both formats. The API uses the existing transaction service, category choices and ML client. This keeps a 1,000-row import to one batch prediction for distinct unremembered titles. The synchronous preview avoids storing sensitive files or creating a background job. PDF.js and its worker load when a PDF is chosen.

### 1. Extract the transaction fields

* **CSV and TSV** support UTF-8 and UTF-16 with a byte order mark, comma, tab, semicolon and pipe separators, quoted values, embedded newlines, and common bank preambles and footers. The reader numbers blank and repeated headings. If Dr/Cr appears twice, check that the selected column describes the payment amount. The running balance can have a separate indicator. For headerless tables, choose columns from the first transaction. Missing trailing fields can be reviewed. Misaligned extra values stop the import.
* **Dates** default to day first. The reader prefers the transaction date over the value date and switches to month first when that is the only consistent order. Check the ordering if both are possible. ISO dates retain the written calendar day. A two-digit year means 20xx.
* **Amounts.** Interpret split withdrawal/deposit columns, type markers, signed values, or an explicit all-expense or all-income choice. Ask when plain positive amounts have no direction. Parse Indian and western number grouping. Keep decimal strings through review, sum integer paise and store signed Decimal128 amounts. Invalid calendar dates, contradictory directions, unsupported currencies, ambiguous amounts and missing merchants need correction or exclusion.
* **PDF tables and UPI lists** use text positions to group lines, identify headings and align amounts. The parser handles repeated headings, wrapped descriptions across pages and common summary pages. It also recognizes date-led blocks with a single paid-to or received-from line and a rupee amount. Unlock supported password-protected PDFs locally. The limits are 5 MB, 50 pages, 100,000 text items and 1,000 transactions.
* **Scanned pages** can be read locally when you select **Read scanned pages** or **Read this scan**. Pages without selectable text use the English Tesseract worker, downloaded from FinTrack only when needed. Up to 10 scanned pages are allowed within the 50-page limit. Any scan in a file leaves all its payments unselected. Check the row count, digits, dates and payment direction against the original. Poor scans, image overlays and unsupported layouts can cause omissions or errors. Use the bank's CSV export if the table cannot be verified.
* **Merchant extraction.** Rule-based named entity extraction removes common payment rails, VPAs, reference numbers and bank codes. Aliases preserve meaningful distinctions such as Swiggy and Swiggy Instamart. A separate narration can still flag a refund. Unknown text remains editable. This stage uses patterns and aliases, with no trained entity model.

### 2. Decide which rows need attention

The browser sends only complete entries to `POST /api/transactions/import/preview`. Each contains a title, decimal amount, direction, ISO date and optional SHA-256 reference digest. The original file, passwords and raw reference fields stay on the device. Cleaned titles can still contain names or other personal information. Only expense titles go to the configured ML service. The server derives the owner from authentication and hashes incoming reference digests again with the owner ID. Treat digests as sensitive matching data.

The response contains the review UUID, server date, expense and income choices and an ordered suggestion for each complete entry. It creates no transactions or rules. The review combines these suggestions with local extraction warnings. Each row has one primary group, with all applicable warnings displayed.

| Priority | Group | Decision |
| --- | --- | --- |
| 1 | Possible duplicates | Same reference in this file or the user's saved history. When either reference is missing, compare the normalized merchant, signed amount and a two-day window. Different references protect repeated purchases. Keep the first occurrence if it passes other checks. |
| 2 | Transfers and refunds | Look for reversals, refunds, cashbacks, self-transfers, or opposite payments to the same normalized merchant for the same amount within two days. Let the customer decide. |
| 3 | Needs review | Includes invalid fields, unconfirmed payment statuses, unclear recipients, future dates, unknown credits, ML outages, abstentions and low scores. |
| 4 | Ready | A valid row with no warning and a trusted personal rule, a clear salary credit or an accepted model suggestion scoring at least 0.65. |

The [packaged classifier](../ml-service/MODEL_CARD.md) uses word and character TF-IDF features, purchase concepts and logistic regression. Its own word evidence, minimum score of 0.35 and top-two margin of 0.10 gate suggestions. The stricter import cutoff of 0.65 governs automatic selection. A model score is a ranking signal. It has no guarantee of calibrated probability. Income uses a separate salary rule. Other credits require an explicit income category.

### 3. Confirm once and learn only with permission

`POST /api/transactions/import/confirm` takes the review UUID and selected entries with final fields, category, duplicate approval and optional merchant memory. Validate the full selection before writing. The service checks saved and in-file matches again and returns a conflict for unexpected duplicates. The UI refreshes these matches and removes them from the selection. Confirmation saves the customer's choice without running another prediction.

Transaction IDs derive from owner, request UUID and selection position. A private payload fingerprint protects retries. If a response is lost the browser freezes the selection and offers a retry. Already committed rows are verified and only missing rows are inserted. This supports ordered-insert recovery. Separate simultaneous imports with different UUIDs can still race. The writes are not a single multi-document database transaction.

The journal supports income and expenses. Transfers and refunds start excluded. Including one records the selected income or expense and affects reports. There is no automatic account transfer, matching ledger adjustment or refund netting. Customers can opt in to remember a category for an exact normalized expense title. This replaces the prior rule for that title and applies to future previews. Save up to 25 rules per batch. Rule failures are reported separately from successful transaction writes. The shared classifier does not train on customer corrections.

## Measured quality

The local integration used Spring, a temporary in-memory MongoDB and FastAPI model `2026-12-29-v6`. The [reproducible benchmark](../ml-service/training/statement_benchmark.py) passed 293 compatible synthetic Indian debit narrations through the CSV parser and model. The running API reproduced the same counts. The benchmark uses nine compatible categories, fixed dates and unique amounts, with no saved rules or prior transactions.

| Question | Result |
| --- | ---: |
| How often did the model suggest a category? | 279 / 293 · 95.2% |
| How many suggestions were correct? | 272 / 279 · 97.5% |
| How many rows were correct counting abstentions as misses? | 272 / 293 · 92.8% |
| How many were ready without manual action? | 217 / 293 · 74.1% |
| How many ready categories were correct? | 212 / 217 · 97.7% |

Five preselected categories were wrong. All rows remain inspectable. These numbers describe a synthetic regression check, with source data also used in earlier experiments. They do not measure live accuracy, time saved, PDF extraction accuracy, entity recognition accuracy or duplicate recall. [Source and label mapping](../ml-service/training/corpus.py) pin the public dataset revision and exclude incompatible labels. The benchmark excludes overlapping normalized training families and ambiguous labels.

The test suite covers date and amount handling, payment direction, merchant aliases, risk flags, PDF coordinates, explicit inclusion, isolation between users, duplicate overrides, category memory, and retries. Browser checks compared a fictional 150-payment CSV with two Dr/Cr columns against a matching paginated PDF. They also covered a password-protected file, a three-payment English scan and UPI-style payment lists. A separate 1,000-row save and retry left exactly 1,000 rows. A fresh preview flagged all of them.

### Reproduce and roll out

1. From `backend` run `./mvnw verify`. From `frontend/expense-tracker` run `npm ci`, `npm test`, `npm run lint` and `npm run build`.
2. From `ml-service` use the [training environment](../ml-service/MODEL_CARD.md#reproduction) with Node available. Run `python -m training.fetch_sources --output training/raw` if needed, then `python -m training.statement_benchmark --raw-dir training/raw`. The script mirrors the import threshold. Keep it synchronized with `StatementImportService`.
3. Before a production rollout, apply the [additive MongoDB indexes](../ops/mongodb/statement-import-indexes.js) to the intended database. Production disables automatic index creation. Deploy the backend before the frontend. The current ML endpoint and model bundle are compatible. The legacy batch endpoint remains available.
4. Validate with consenting testers and redacted statements from each supported provider. Hold out whole merchants, statement layouts and time periods. Double-label dates, paise, directions, merchants, purpose, duplicates and reversals. Record per-format row recall, exact field accuracy, duplicate precision and recall, preselected error rate, review coverage and median completion time against manual entry. Investigate any dropped rows or incorrect signs before extending support.
5. Expand from observed errors. Start with new column aliases and payment patterns. Evaluate trained entity recognition and additional OCR languages on representative labeled statements. Compare model changes on a frozen test split and inspect calibration by provider and category. Use opt-in corrections with separate consent for shared training.
