# AI Quick Add

Open **Quick add** in the workspace header with a tap, **Ctrl+K** or **⌘K**. Type a short expense list and select **Review expenses** or press **Ctrl+Enter** or **⌘Enter**. Check the amounts, dates and category suggestions. Change any field, add a missing row or remove an unwanted one. The save button shows how many expenses will be added.

| Example | Expected review |
| --- | --- |
| I spent ₹120 on lunch, ₹60 on an auto and ₹250 on groceries. | Three expenses totaling ₹430 |
| Aaj 120 ka lunch kiya, 60 auto mein aur 250 ki groceries li. | The same purchases dated today |
| आज १२० रुपये का लंच, ऑटो ६० और किराना २५० | Hindi descriptions with rupee amounts in decimal digits |
| पानी पूरी ३० और पानी का बिल ४०० और कुत्ते की दवा ९० | Food, Utilities and Pets totaling ₹520 |
| ghar ka kiraya 7000, pet dard ki dava 100 aur doodhwale ko 60 diye | Rent, Health and Grocery totaling ₹7,160 |
| kal chai 20, auto 60 | Both dates need confirmation. **Use yesterday** fills only the missing dates. |
| Tea 20, lunch | The second expense needs an amount. The original sentence stays available to edit. |

## Speak expenses

Select **English (India)** for primarily English notes or **हिन्दी / Hinglish** for primarily Hindi notes, then **Speak expenses**. Allow microphone access only when ready. For fast lists, say “रुपये” with each price and leave a short gap between purchases. Try “बीस रुपये की चाय और पचास रुपये का दूध” or “chai twenty rupees, milk fifty rupees”. The same language stays selected when you return from review.

Quick Add converts “ek sau bees” to 120, “डेढ़ सौ” to 150, “ढाई हज़ार” to 2,500 and “saadhe teen sau” to 350. It handles joined forms such as “dosau”, and can keep a purchase together across speech segments. Use “phir”, “उसके बाद” or “और” between purchases when changing the order of names and amounts.

The browser can confuse सात (7) with साठ (60), or miss a purchase altogether. The first reading stays editable. If other readings appear, select the full wording you meant or edit the note. Some options are suggested spelling corrections for similar-sounding words. No alternative price is substituted automatically. Check the number of purchases as well as the total.

Choose **Stop** or pause for about four seconds after a final phrase. The browser can end a session earlier. Each session has a 45-second limit followed by a short wait for final words. **Speak more** appends to the existing note. The small × beside Stop discards the current dictation. Review and edit the transcript, especially the amounts, before selecting **Review expenses**. The microphone alone cannot submit or save expenses.

The browser handles [speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). It may send microphone audio to its own service. FinTrack does not record or upload audio. Only the text you submit for review goes to the FinTrack API. Browser support varies. HTTPS or localhost is required. If recognition is unavailable, use the keyboard microphone or type amounts as digits.

The client replaces tentative words as recognition updates arrive. Only finalized speech enters the note. It converts common spoken amounts, including hundreds, thousands, lakhs and paise, into digits. Review handles the resulting text the same way as typed input. The separate API parser still expects numeric amounts.

## Fast speech check

[Hindi-English speech research](https://www.isca-archive.org/interspeech_2022/antony22_interspeech.html) treats switching languages as a recognition problem. FinTrack's [category model](../ml-service/MODEL_CARD.md) only sees the resulting words. The browser can return [several alternatives](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/maxAlternatives). Quick Add requests four and rebuilds the note from [final segments](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognitionEvent/results). Chrome returned `phrases-not-supported` when tested with contextual hints. Slowing eight synthesized recordings to 76% speed also failed to recover a missed price. Neither experiment is enabled in the app.

We played 16 synthetic lists in three styles, with the same 37 purchases per style. The macOS voices Lekha and Rishi used rate settings of 185–230. We passed the first transcript through a local Spring preview and the v6 model, without personal rules. A list counts as correct only if every expected value appears in order and the number of purchases matches. A rejected preview counts as a miss.

| Style | All amounts in transcript | All amounts in preview | All amounts and categories in preview |
| --- | ---: | ---: | ---: |
| Natural lists, including runs without separators | 12/16 | 12/16 | 9/16 |
| Amount first, with rupees | 14/16 | 13/16 | 9/16 |
| Item first, with rupees and pauses | 14/16 | 14/16 | 8/16 |
| Accurate input transcripts across all styles | 48/48 | 48/48 | 48/48 |

These are development checks with two synthetic voices. The audio result of 26/48 complete lists cannot establish accuracy with human accents, devices or noise. For example, Chrome sometimes returned ₹7 for ₹60 or omitted the last item. Saying “rupees” helped amount capture in this run, with little effect on full-list accuracy. A real speech benchmark needs consented Hindi and Hinglish recordings, held-out speakers and separate amount, category and whole-list scores at different speeds.

Run `npm test` in `frontend/expense-tracker` for deterministic transcript tests. For an optional acoustic check, use macOS with those voices, Chrome and Playwright available to Node. The [test script](../frontend/expense-tracker/scripts/check-fast-speech.cjs) denies microphone permission and sends only generated audio to the browser recognizer. It prints expected categories, transcripts and whether their amount sequences match. To evaluate the preview columns, submit each returned `text` to a local test account's preview endpoint and compare the ordered amounts and categories. Never confirm the drafts.

```sh
node scripts/check-fast-speech.cjs
node scripts/check-fast-speech.cjs --amount-first
node scripts/check-fast-speech.cjs --with-rupees
```

## Why this workflow

[Sayve](https://getsayve.app/) demonstrates capturing several purchases together and correcting the results before confirmation. [Todoist](https://www.todoist.com/help/todoist/get-started/todoist-glossary-cA60laWMH) makes quick capture and date recognition available across its workspace. [Monarch](https://help.monarch.com/hc/en-us/articles/16116906962452-About-Goldi-Monarch-s-AI-Assistant) previews transaction changes and asks for permission. FinTrack combines those interaction patterns with text input, INR amounts, personal category rules and a total that updates as you edit.

For the three-purchase example with default dates and accepted categories, the existing form requires three opens, six fields and three saves. Quick Add needs one open, one text field, one review and one save. These are interaction counts checked in a browser. Actual time saved depends on how often people need to correct a draft. A useful follow-up study would compare median completion time, incorrect saved rows and abandoned attempts for the same purchases on mobile, alternating which method participants try first.

## How it works

1. React keeps the sentence and drafts in the open dialog. Preview sends the text only when requested. Closing the dialog discards unsaved drafts. Going back to edit the sentence also discards row edits.
2. Spring authenticates the account and parses one explicit INR amount per purchase. Amounts use decimal arithmetic. The server resolves relative dates using `APP_TIME_ZONE`, which defaults to Asia/Kolkata. A single date applies to the entire list. When dates change within a list, each new date applies until the next date.
3. The transaction service checks personal category rules against the original descriptions first. One request to FastAPI's `/predict/batch` covers the remaining distinct descriptions. The [classifier](../ml-service/MODEL_CARD.md) uses TF-IDF, purchase concepts and logistic regression. Short Hindi descriptions are normalized before inference. The model receives descriptions without the account ID, amount fields, date fields or full input note. A model outage or low confidence leaves an editable **General** category with a reason.
4. React shows the source text, editable rows and sum in integer paise. It flags matching descriptions, dates and amounts within the draft. Legitimate repeated purchases remain possible. The user decides which entries to keep.
5. Spring validates every reviewed row, including ownership of custom categories, before writing to the existing MongoDB `transactions` collection. Each row is a standard expense with a negative Decimal128 amount. Reviewed categories are saved as manual selections. Saving skips prediction and leaves personal rules unchanged. A matching receipt triggers the existing `transactions-updated` refresh.

## API and limits

Both requests use the existing bearer token. The API gets the owner from the authenticated principal.

- `POST /api/transactions/quick-add/preview` accepts `{"text":"Tea 20, auto 60"}`. The response includes a fresh UUID in `requestId`, `today`, available `categories` and an `expenses` array. Each draft has a title, amount string, nullable ISO date, category and category status. Preview writes no transactions.
- `POST /api/transactions/quick-add/confirm` accepts that `requestId` and the final `expenses` array. Each item contains only `title`, `amount`, `date` and `category`. The response echoes the UUID and saved count. The UUID identifies a retry. It grants no access to another user's data.

Use up to 1,000 characters and 12 expenses per review. A description can have up to 200 characters. Each positive amount can have up to 12 integer digits and two decimal places. Use commas, new lines or conjunctions such as “and”, “aur” and “और”. Lists like `tea 20 auto 60` work when the order is consistent. Use today's date, yesterday, an ISO date or day/month/year. Future dates cannot be saved.

This is a constrained parser for everyday purchases. It does not handle general conversation, amounts written entirely in words, currency conversion or arithmetic. Use separate entries for income, refunds and transfers. Keep quantities and unrelated numbers out of the sentence. Always check the preview, especially when mixing dates or using unfamiliar merchant names.

## Persistence and recovery

No new collection, index, migration, training job or external AI key is required. The original sentence is not stored as a separate field. Only reviewed descriptions and transaction fields are persisted, along with an internal batch fingerprint excluded from API responses.

The server derives row IDs from the account, request UUID and position. [MongoDB multi-document writes](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) can succeed partially. If confirmation times out, **Retry save** resends the same immutable request, checks the stored fingerprint and fills missing rows. Conflicting reuse of an existing batch returns HTTP 409. This is recovery for the current submission. Reopening Quick Add creates a new request, and a replay after deliberate deletion can recreate a missing row. Check Transactions before re-entering an uncertain batch.

## Verification and rollout

Run the [standard app checks](../README.md#tests-and-build), frontend `npm run lint` and `python -m unittest discover -s tests` in the ML environment. For a staging check, deploy the updated classifier and Java API before the frontend. Verify that preview leaves history unchanged, a saved category rule wins, a missing date blocks saving, and repeating an identical confirmation adds no extra rows. The integration tests use an in-memory MongoDB-compatible server. Verify against staging MongoDB before releasing to production.
