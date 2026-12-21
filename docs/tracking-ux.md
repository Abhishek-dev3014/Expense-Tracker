# Overview and transaction usability

This iteration improves the existing tracker for personal, student, and household use. It is based on the supplied screenshots, source-code review, and general usability research. No customer interviews, session recordings, or product analytics were available; the behavioral statements below are hypotheses, not measured findings.

## Shared tasks and design decisions

| Likely task | Change | Reason |
| --- | --- | --- |
| Check recent purchases quickly | Recent activity now appears before the chart | Make the everyday review task easier to reach |
| Understand today's spending | Replace the all-time expense card with spent today in expense mode | Different time frames answer different questions instead of repeating the same amount for new users |
| Understand a new account with little history | Default to a daily chart for the current month; retain 3M and 6M | A few days of data remain useful without five empty historical months |
| Find a remembered purchase | Combine description search, date presets, type, and category | Users can recognize a date/category without recalling the exact description |
| Review many entries | Group by Today, Yesterday, or calendar date | Make the chronological structure visible |
| Move from overview to details | Preserve the expense-only choice in the View all link | Match the transaction list to the task the user started |
| Recover from no results or network failure | Reset filters, retry, and disable stale export | Clearly distinguish no matches from unavailable data |
| Record shared purchases | Preserve edit, split, and delete controls with accessible names | Household users retain existing shared-expense functionality |
| Record an expense on a phone | Wider primary action and touch targets, responsive filters, stacked rows | Reduce precision and horizontal scrolling requirements |
| Confirm a completed action | Announce successful create/delete operations | Make the result of an action visible |

Students can use Expenses only without entering income. Household users can use custom categories and the existing split flow. Users managing income retain the full overview. The app does not infer someone's occupation, family status, income adequacy, or financial health.

All figures describe recorded transactions. Recorded balance is not a bank balance. Category summaries describe the current calendar month. Date filters use explicit local start/end instants, and filtering happens in the API before pagination. CSV export remains explicitly limited to the current filtered page.

## Evidence informing the design

- [Nielsen Norman Group: Recognition vs. Recall](https://www.nngroup.com/articles/recognition-and-recall/): visible choices and recognizable labels reduce the need to remember information.
- [Nielsen Norman Group: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/): prioritize frequent tasks while retaining access to secondary detail.

These sources support general interaction principles; they do not establish preferences or improved retention for this product.

## Validate with customers

Recruit people from all three audiences and observe these tasks with their permission and suitable sample data:

1. Record a purchase, then confirm that it appears in recent activity.
2. Find a grocery expense from last month without knowing its exact title.
3. Explain what each overview amount means and whether it is an actual bank balance.
4. Find the category contributing the most to monthly spending and inspect its entries.
5. Recover from an empty search and edit a mistaken entry on a phone.
6. Locate the split action for a shared household purchase.

Record completion rate, time, mistakes, and participants' explanations. Compare with the prior interface before claiming an improvement. Ask which information they look for first and what makes them stop tracking. Do not collect transaction descriptions or amounts for analytics. No telemetry or third-party tracking was added in this change.

## Verification

- Frontend production build and ESLint.
- Existing frontend suite plus calendar-boundary and daily-summary regression tests.
- Browser checks use an isolated, temporary API with synthetic records, never a real account. Desktop and 390px mobile layouts, combined filters, empty-result recovery, pagination, and expense-mode navigation are checked separately from backend integration.

## Logging another purchase

The product question is whether a student paying for lunch or an employee taking an occasional cab can record a familiar expense without setting a schedule. In [an Indian personal finance discussion](https://www.reddit.com/r/personalfinanceindia/comments/1dvdrnj/), people described forgetting small UPI purchases and concerns about granting SMS access. [Another thread](https://www.reddit.com/r/personalfinanceindia/comments/1okqec6/how_do_you_track_your_expenses_with_minimal_effort/) describes the effort of manual entry and the difficulty of identifying a ride from a person's payment name. These anecdotes suggest a task to test. FinTrack customer adoption and time savings are unmeasured.

| Product pattern | FinTrack decision |
| --- | --- |
| [Wallet templates](https://support.budgetbakers.com/hc/en-us/articles/7077050225042-Using-Templates) and [Money Manager bookmarks](https://help.realbyteapps.com/hc/en-us/articles/360042743374-How-to-make-a-bookmark) reuse familiar details. | Show up to three frequent expenses on Overview with the last amount, without requiring setup. |
| [YNAB duplication](https://support.ynab.com/en_us/how-to-edit-and-delete-transactions-BJG4oS1s) lets people reuse a selected transaction and adjust the date. | Add again opens a draft from a specific expense or income in Transactions. It starts on the user's local day and needs an explicit save. |
| [Fold recurring suggestions](https://help.fold.money/hc/en-us/articles/22026039651602-What-are-recurring-suggestions-and-how-do-I-use-them) use past transactions to suggest schedules. | FinTrack already has recurring payments. Keep unscheduled repeats separate and skip entries with a recurring schedule or splits. |

The shortcuts use only the signed-in dashboard's existing history in memory. The initial rule counts distinct local days per normalized description within 30 calendar days including today. Two days qualify. Rank by days and break ties by recency. Hide the section if nothing qualifies. The window, minimum and limit are design choices to validate.

Use the latest amount. Fall back to Auto-detect for uncertain, General or conflicting expense categories. Changing the description clears an inherited category. A manual choice takes priority. Personal ratings and the option to remember a category start fresh. The duplicate warning compares the draft with the source day, amount and normalized description only. A second identical purchase can be legitimate.

For a usability check, give participants a synthetic history and ask them to log a changed fare, repeat the same lunch twice in a day, cancel a duplicate, and find an older transaction. Compare time, wrong amounts, category corrections and unintended saves against ordinary entry. Check if they can explain the difference between Add again and recurring payments. Collect feedback with consent and avoid recording private purchase details.
