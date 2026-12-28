# FinTrack UI

The homepage lets a visitor explore a sample balance, record a purchase, adjust a budget and try a savings goal before creating an account. The sample uses rupees, just like the signed-in workspace.

## Design review · 27 December 2026

I chose ten personal finance sites with comparable expense or budgeting tools. I compared desktop homepages in Chrome at 1360 × 870, including computed colors, navigation, first actions and the way each site presents its product. The order groups similar design decisions. It carries no popularity ranking. The colors below are examples from those pages and can change over time.

| Reference | What stood out | Decision for FinTrack |
| --- | --- | --- |
| [Spendee](https://www.spendee.com/) | Deep green text `#11271F` over a bright outdoor scene with a small spending summary | Use open sky behind the headline and put the detailed landscape below the buttons. |
| [Monarch](https://www.monarch.com/) | Full-width lifestyle imagery, warm cream `#FDF8ED` and orange actions | Give the hero a full-width scene and keep the sections below it warm and quiet. |
| [Goodbudget](https://goodbudget.com/) | Illustrated activities connect the phone example to a green `#23A455` section | Use a wallet, a chart and a balloon to distinguish the three demos. |
| [Copilot Money](https://www.copilot.money/) | Dark blue ink `#143352` over a light blue backdrop, with a prominent balance example | Make the main figure easy to scan and keep the chart interactive. |
| [Rocket Money](https://www.rocketmoney.com/) | A simple two-column layout and a near-black `#111111` action next to the product | Pair one solid primary action with a quieter demo link. |
| [Wallet by BudgetBakers](https://budgetbakers.com/en/) | A mint `#24C092` action and small financial highlights around a dashboard | Use one smaller travel goal that opens the matching walkthrough. |
| [PocketSmith](https://www.pocketsmith.com/) | A large spending chart beside a serif headline in deep purple `#650D85` | Pair an expressive headline with plain, legible numeric labels. |
| [Quicken Simplifi](https://www.quicken.com/products/simplifi/) | A purple `#471CFF` action paired with an overview link | Offer both signup and hands-on exploration in the first screen. |
| [Actual Budget](https://actualbudget.org/) | Dark blue text `#102A43`, a dashboard example and direct access to a demo | Keep the walkthrough on the public page with no account required. |
| [YNAB](https://www.ynab.com/) | An illustrated app and a high-contrast lime `#AEE865` action with a short setup note | Answer the bank connection question alongside the first action. |

## Implementation plan and design decisions

1. **Give every action a consistent role.** Use dark pine for text and deep green for the main action. Keep most financial panels white. Reserve the warmer tones for expenses and use words and arrow directions alongside the colors.
2. **Show the product in the hero.** Label the example balance, let visitors switch between 7 and 30 days, and let them inspect individual balances using a pointer, touch or the keyboard. Keep the figures and controls in the page so they can resize independently of the art.
3. **Connect the examples.** A sample purchase changes spending, the latest balance and the remaining budget. Adding to the travel fund updates the progress in the hero. Keep all sample data in React state, separate from account data, browser storage and API calls.
4. **Carry the design into the app.** Keep the lake illustration on account screens and use the feature artwork in empty states. Load the dashboard code on demand. Match the overview placeholders to the final grid, keep real data visible during an overview refresh and show a retry action if goals fail to load.
5. **Check the complete path.** Verify narrow screens, keyboard focus, reduced motion, loading and failed requests in addition to the initial view.

## Palette and typography

| Role | Color |
| --- | --- |
| Headings and primary text | `#102F2B` |
| Primary action and hover | `#075949` and `#043E35` |
| Public background and app background | `#FFFEFA` and `#F5F8F6` |
| Secondary text and borders | `#50645F` and `#DCE6E1` |
| Expenses, budgets and savings demo backgrounds | `#E3F6E8`, `#DCF2FF` and `#FFECD3` |
| Income and spending text | `#117556` and `#A74A20` |
| Income and spending bars | `#138165` and `#E78452` |

DM Sans is the primary interface typeface. Newsreader italic adds emphasis to public headings. Manrope remains on workspace headings and key figures. All three are served locally. Financial figures use Indian currency formatting.

The shared colors live in [index.css](../src/index.css), the public layout in [welcome.css](../src/styles/welcome.css), and request feedback in [loading.css](../src/styles/loading.css). The [illustration notes](illustration-prompts.md) include all five files and their generation prompts.

## Public pages

- The homepage at `/` links to sign-in and signup. Visitors with an existing session can open the dashboard directly.
- The landing illustration frames the sample balance with rupee coins and a sprout. The mobile layout keeps the right side of the scene below the chart.
- The Travel fund preview and the savings demo share an SVG balloon scene. The balloon rises as the sample fund grows from ₹7,500 to ₹10,000. The amount, percentage and remaining target stay readable with motion disabled.
- In `#why-fintrack`, visitors can adjust the number of ₹180 coffees per month and compare the cost with the ₹10,000 travel goal. This example stays separate from the purchases and savings in the demo.
- The floating navigation highlights the current section. It becomes more opaque on scroll and uses a solid background when visitors prefer reduced transparency or the browser lacks background blur.
- Each card in `#features` opens the matching example in `#how-it-works`. The sample resets when the visitor leaves the page.
- The short animations settle automatically. The system preference for reduced motion disables animations, transitions and smooth scrolling.
- The landing components and sample calculations are in `src/pages/Landing`. The artwork is in `public/illustrations`.

## Request feedback

The [running animation in Reddit’s mobile feed](https://www.marvlous.com/ios/reddit) inspired a short running cycle. FinTrack’s [SVG runner](../src/components/ui/RupeeLoader.jsx) pairs the gold ₹ coin and green sprout from the homepage with a pair of sneakers. Its [CSS animation](../src/styles/rupee-loader.css) keeps the symbol upright through each stride. Reduced motion leaves a static coin and the same status text.

- Use `LoadingState` for the workspace, panels and tables. On phones the overview caption sits above the card placeholders so it stays visible. Transactions uses `LoadingCaption` above the filters and `SkeletonRows` below them.
- Use `LoadingIndicator` for labeled actions and refreshes. `RequestButton` keeps a row action’s size and accessible name while its click handler runs. Return the request promise from the handler so the button can stop the animation and re-enable on completion or failure.
- Keep routine background sync quiet. Never delay a response to finish a cycle.

## December verification

- The optimized frontend built successfully. ESLint and 57 frontend tests passed, including three tests for the landing page calculations.
- At 320, 390 and 1440 px, the coffee example covered zero to 30 cups, the link to the travel goal, all five ₹500 contributions and the reset. The phone checks used reduced motion.
- Chrome layout checks covered 27 widths from 320 to 1920 px. The interactive walkthrough, chart, navigation, FAQ, login recovery and signup flow ran at 390 and 1440 px. Automated axe scans reported no violations in the tested landing, budget demo, goal demo, login, signup or overview states at those two widths.
- At 320, 390, 768, 1024 and 1440 px, checks covered delayed dashboard code and data, switching to expenses only, opening the expense dialog, and retrying a failed goals request.
- The rupee loader stayed in view at those five overview widths. Chrome checks also covered reduced motion, a delayed dashboard after sign-in, interrupted transaction searches, failed requests and retries, and loading on the ten other dashboard routes at 320, 390 and 1440 px.
- Signed-in checks used intercepted local API responses. No live accounts or production transactions were used.

## Interface conventions

- The overview shows lifetime balance separately from the current month's income, expenses, and savings. Monthly calculations use transaction dates, including the year.
- The overview's Expenses only button switches to monthly spending, daily average, lifetime expenses, an expense chart, and paginated recent expenses. It keeps Add expense available and hides the income action on the overview. Full overview restores the original summary. This display preference is saved per account in this browser; transaction data and other pages are unchanged.
- The cash-flow chart covers the last six calendar months and explicitly includes empty months.
- The primary action is Add expense; Add income is a secondary action. Both use the same accessible dialog component, default to today's local date, support decimal amounts, and show submission errors without discarding input.
- Transactions update after saves without reloading the entire application. Search resets pagination and safely encodes query text. CSV export explicitly applies to the visible page.
- Mobile transaction rows keep amounts visible and move the category/date into a subtitle. Navigation becomes a keyboard-accessible drawer below 1024 px.
- Use actual empty states instead of illustrative data in the product. API errors are distinct from an empty account.
- Sign-in and sign-up share the green palette, practical feature descriptions, and an accessible show/hide password control.
- Analytics labels distinguish all recorded spending from monthly figures; the previous average across weekday groups is no longer presented as a daily average.
- Colour tokens and layout styles live in `src/index.css`; the reusable brand is in `src/components/ui/Brand.jsx`.

## Verification

Run from `frontend/expense-tracker`:

```sh
npm run dev
npm run build
npm run lint
npm test
```

The finance tests cover monthly filtering, year boundaries, transaction types, category grouping, empty accounts, and expense filtering before pagination. Desktop and mobile browser checks were performed with mocked API responses, including all dashboard routes, transaction creation and failed-save recovery, modal keyboard navigation, search, pagination, CSV download, and empty/error states. Expenses-only checks cover view switching, saved preferences, account isolation, expense creation and refresh, income-only empty states, and widths from 320 to 1440 px. Production database connectivity and live authentication were not exercised by those browser checks. The signed-in workspace only displays data returned by the API.

## October 10 refresh validation

- Frontend unit tests, ESLint, and production build pass.
- Browser checks used a local mock API: sign-in, show/hide password, expense creation with immediate refresh, expenses-only persistence, and mobile navigation.
- Reviewed overview at 320, 390, 768, 1024, and 1440 px; checked the remaining dashboard routes on mobile and desktop, including analytics after responsive chart resizing.
- Preview transactions belong only to the temporary local fixture server. No production transactions or credentials were used.

## Custom categories

The transaction dialog offers Add category underneath the category selector. A successful save immediately selects the new category, then lists it under Your categories on future visits. Categories are stored in MongoDB by authenticated account and transaction type, so expense and income lists stay separate and follow the account across browsers. Existing transactions keep their category strings unchanged.

The authenticated GET/POST `/api/categories` endpoints validate names (1–40 characters), normalize whitespace and case for duplicate matching, and atomically upsert against a unique account/type/name index. The backend must deploy alongside the frontend. Loading or saving failures remain visible and retryable; the UI never claims a failed save persisted.

Category handler tests cover account scoping, validation, built-in reuse, concurrent duplicate creation, and database failure responses. Local browser checks with a mock API cover creating a category, selecting it immediately, reloading and reusing it, saving an expense with it, and keeping it out of income categories. Production database writes were not used for testing.
