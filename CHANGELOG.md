# Changelog

All notable user-visible changes to StockPilot. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The app is versioned `0.1.0` in
`package.json`. Until a release is tagged, changes are grouped by the branch that introduced them.

## [Unreleased] — Split by price paid (`claude/price-paid`)

- Lots can split their cost by what each line cost on a receipt or invoice: tax, shipping and a
  discount on the whole document are shared in proportion, to the cent ($10 + $30 with $4 tax
  cost $11 and $33). A line without a price is never guessed; an equal split is offered.
- Before saving, a line's cost can be set by hand as long as the lines add up to the total. The
  lot page and its history say which lines were set by hand and what the split gave them.
- Editing such a lot shows each line's price paid; correcting one re-splits only the cost still
  in stock, and the history records the change.
- A backup holding such a lot is version 2, so older versions refuse it instead of loading it as
  split by estimates. Every other backup is unchanged.
- So is a backup holding what the receipt reader records (the document a lot or item came from, an
  item's reviewed barcode or SKU), which older versions would drop without a word.
- The browser's database moves from version 2 to 3 on the first save of such records, in the same
  step as that save. An older StockPilot open in another tab stops using the records and asks for a
  reload; one opened later says the records were saved by a newer version. Browsers that never save
  such records stay at version 2 and still open in older versions. This can't be undone in a browser.

## [Unreleased] — Ask StockPilot · private beta

- Ask and Talk follow the visible screen when the phone keyboard moves. Ask
  makes more room for replies and expands the message field up to three lines.
- If another sale leaves fewer units than an Ask draft needs, you can now reply
  with the new quantity and review the corrected draft.
- Ask combines local inventory questions, editable dictation and purchase or sale drafts.
  Review still opens the usual item and sale forms. The plus menu opens photo or CSV tools.
- On phones, find Insights, Count and Settings under More outside guided lessons.
- Asking about overall profit after an item lookup now uses the financial answer.
- Ask keeps the newest reply visible when the phone keyboard opens. Switching tabs
  stops dictation and keeps the draft, chat and unsent text in memory until reload
  or a change in records, mode or currency.

## [Unreleased] — Voice review fixes

- The inventory picker stays in place when listening stops or the dialog resizes.
- During a stock shortage, “two total” now prompts for quantity or price before
  changing the draft. The stock warning also reads the sale total back.

## [Unreleased] — Voice conversation follow-ups

- If a sale exceeds stock, you can retry the quantity after an invalid reply without starting over. The original price basis stays in place.
- Longer conversations keep the seven most recent exchanges intact when the eighth slot rolls over. The new exchange enters the transcript once.
- A pinned summary keeps the current purchase or sale and its total above the reply box, even while the conversation compares hypothetical prices.
- Voice conversation now asks for a count when it recognizes an uncounted plural such as “lamps”. After “How many did you sell?”, it accepts “make it two”. Other ambiguous corrections still require clarification. Currency, date and playback messages are more specific.

## [Unreleased] — Voice conversation

- Ambiguous corrections now ask whether the number is a count or a price. Review stays disabled until the question is resolved. You can correct a count while the price is still missing.
- Both voice modes understand “a dozen” and “at 10 each”. Sale matching handles “my”, “our” and “the”. Conversation mode confirms a percentage fee against the sale total and checks again if that total changes.
- The quick preview updates an existing screen-reader region. Voice input explains when leaving the app paused it. Currency and cent errors now explain how to enter the amount.
- The private beta voice dialog now offers spoken turn-taking, typing, interruption, price and quantity corrections, expense updates and follow-up questions.
- Compare possible resale prices while reviewing a purchase. The original purchase stays in the draft until the user explicitly saves it in the normal form.
- Spoken replies use an available local English voice. Browser recognition may use its own speech service. There is no new backend or paid AI dependency.

## [Unreleased] — Private beta voice entry

- **Talk to StockPilot** on Overview and Inventory prepares editable purchase and sale drafts, finds items by name or SKU and answers supported questions. Browser speech recognition is optional. The paid scanner stays off.

## [Unreleased] — beta release candidate 4, `claude/beta-rc-4` (on top of `claude/beta-rc-3`; not deployed)

Database version (2), backup format and stored records are unchanged.

### Changed
- **A damaged or incomplete backup file** is now refused with "We couldn’t open this backup. The file
  may be incomplete or damaged. Please choose another StockPilot backup." instead of "it isn't valid
  JSON". Another file can be chosen straight away.
- **The beta's feedback link** is added when the beta is deployed, from a GitHub secret, so it never
  appears in the public build log or build files. With it, Settings → Feedback & problems → Send
  feedback opens the feedback form, and the welcome note points there.

### Fixed
- **Leaving an unsaved Max Bid plan** (another screen, Back, reload) now asks "Discard what you’ve
  typed?", like the forms in dialogs. Keep editing keeps everything typed. An untouched or cleared
  form, and a saved plan without changes, leave without asking (SP-041).

### Tests
- A restore into a completely clean browser: a business with bulk lots, payouts, two closed months
  and photos is backed up, restored in a new browser from the welcome screen, and compared record by
  record, screen by screen and pixel by pixel; closed months stay closed.

## [Unreleased] — beta release candidate 3, `claude/beta-rc-3` (on top of `claude/beta-rc-2` @ `52a9558`; in the private beta since 2026-12-26 as build `020e760-my4qxexo`)

Fixes from Cowork's retest of RC2 and what turned up looking for the same causes. Database version
(2), backup format and stored records are unchanged.

### Fixed
- **A refused save always shows why** (SP-034): the first problem is scrolled into view and its
  field focused, in every dialog and on the Max Bid page; a closed "More details" section opens first.
  Before, pressing Save at the bottom of a long form could look like nothing happened.
- **Switch labels stay on one line on computers** (SP-035): "Start counting", Payouts' choices and
  the others no longer break onto two lines at 1024–1366 px. Count Check's search icon is centred.
  Narrow phones still wrap choices.
- **Last night's backup is "yesterday"** (SP-036), counted in calendar days, not 24-hour periods.
- **One message for a quantity mistake** (SP-037), while typing and after Save, in every form:
  "Enter a number, like 3.", "Use a whole number, like 3.", "Can’t be negative.". Record sale and Add
  stock no longer say "Quantity sold is required." for `1e3`, and Add stock clears an old message as
  you correct it. "Only 5 of … are available" still shows for too many.
- **Deleting what you typed means nothing to discard** (SP-038): Esc closes the form at once again.
- **Dates written the same way everywhere** (SP-039): the running timer's start and the close date
  in the assistant's answers now read like "Dec 25, 2026, 9:30 PM".

## [Unreleased] — beta release candidate 2, `claude/beta-rc-2` (on top of `claude/beta-rc-1`; in the private beta 2026-12-25 to 2026-12-26 as build `f5261ab-my3espgm`)

Fixes from the post-deploy QA of the first beta (`d91e75b`) and the defects found looking for the
same causes elsewhere. Database version (2), backup format and stored records are unchanged.

### Fixed
- **Amounts with a decimal comma are refused, not multiplied by 100** (SP-018): `12,50` used to save
  as 1,250.00. A comma now only works as US thousands grouping (`1,250`, `1,234.50`); anything else
  says "isn't a clear amount. Use a period for cents, like 12.50." In every form, the CSV import and
  eBay reports. The CSV preview now shows cost, asking price and market value.
- **Quantities, counts and percentages are read as strictly** (SP-028): Count Check turned `1.5` into
  15; `1e3` could be read as 1,000; "Slow-moving after 1.5 days" saved as 2. Fields now keep what
  you typed and say what's wrong ("Enter a whole number, like 3.").
- **Your own calendar date everywhere** (SP-019, SP-020): in the evening in the Americas the timer
  saved tomorrow's date, and plans, imports and file names showed tomorrow's.
- **Future dates are refused** (SP-021) on sales, purchase dates, bulk lots, logged time, trips and
  CSV rows: "The sale date can’t be in the future." Records already dated in the future still open
  and can be edited. Planning and Max Bid keep future dates.
- **Installing the beta keeps its name and icon** (SP-022): the install file now loads behind the
  beta's sign-in. The sign-in itself is unchanged.
- **Forms ask before throwing away what you typed** (SP-023): Esc, ✕ and Cancel ask "Discard what
  you’ve typed?" when something was entered. Untouched forms still close at once.
- **Narrow phones** (SP-024): no sideways scrolling from 320 px, the Beta label stays visible, the
  mode name shortens ("Business"), and Count Check's choices wrap. Max Bid plans and payout details
  no longer scroll sideways at 320–375 px (SP-029); wide tables scroll on their own and can be
  reached with the keyboard.
- **"Net inventory gain"** when found units outweigh losses (SP-025), instead of "loss".
- **Erase all data** works when only payouts, plans or time logs are stored, and lists what it
  deletes (SP-026).
- **Room below dialog buttons** on computers (SP-027).
- **Notifications move above an open dialog** so they never cover its buttons.
- **Collector mode without sales** (SP-031, SP-032): the first screen explains values instead of
  promoting sales; Insights has no sales or asking-price wording; suggested questions are about
  the collection.
- **Smaller fixes** (SP-032): the beta welcome note says to reply to the invitation when no
  feedback form is linked; Max Bid mentions the AI scanner only when it's on; Discrepancies says
  "No count yet" before any count; "No in-stock item has gone 60+ days without a sale"; suggested
  questions fit each mode; Settings → About says "Early version"; onboarding steps start at the
  top; dialogs focus the first field; Review differences shows "Choose a reason…" above its buttons
  and moves to the first missing reason; Year-End Review opens on a year that has sales to review;
  switching to Small business sets the low-stock default of 5; demo planning history shows "$".
- **Lesson box** keeps up with a form sliding in on a slow device (SP-030).
- **Labels stay inside their buttons on narrow phones** (SP-033): Count Check's "What to count"
  choices wrap onto a second row at 320 px instead of spilling into each other; a long "Next: …"
  lesson button wraps; the header shows "StockPilot" whole from 360 px with any font.

## [Unreleased] — beta release candidate `claude/beta-rc-1` (version guard, on top of `claude/funny-mccarthy-g5cp6t`; not deployed)

### Added
- Release tooling (no change to the app): the beta deploy workflow reads the Cloudflare project's
  address and production branch before uploading, and stops if they aren't
  `stockpilot-beta.pages.dev` and `main` (Direct Upload projects don't show the branch in the
  dashboard, and a mismatch would put the upload on a preview address).
- **Version guard** (`docs/VERSION_GUARD.md`): the browser database is opened as version 2 (no
  record is changed), so the Oct 2026 release can't save over newer records. A new tab waits with
  "Close your other StockPilot tabs" while an old one is open, then opens by itself; an old copy
  opened afterwards can't read or write the records; a tab replaced by a newer version says so
  and offers a reload. Can't be undone in a browser that has opened it: fix forward, never roll
  back to the Oct 2026 build.

## [Unreleased] — `claude/funny-mccarthy-g5cp6t` (from `fix/tutorial-beta-readiness` @ a9bade8)

### Added
- **"A new version is available"**: open copies check the site's `version.json` (written by each
  build) after opening, every 30 minutes and when you come back to the tab, and offer a reload.
  The check is a request to StockPilot's own site and carries nothing about your records.
- **Two versions in two tabs**: a tab running a different version is noticed. An older one gets a
  warning to close or reload it before making changes; a newer one offers a reload.
- **Copy diagnostics** (Settings → Reporting a problem, and on error screens): version, browser,
  settings and how many records of each kind. Never names, notes, prices or amounts; quoted text
  and numbers are removed from error messages. A preview shows exactly what's copied.
- **Backups are checked**: every backup is read back exactly as Restore would before it's
  reported as saved (and isn't counted as your latest backup if it fails), and every restore reads
  the saved records back from storage to confirm them.
- **Check a backup file** (Settings → Backup & restore) shows what a file contains and whether it
  can be restored completely, without changing anything. Restore lists anything it can't bring
  back (damaged records, missing photos) before you confirm.
- **Download a backup** from the full-page error screen, so records can be saved even when the app
  won't open.
- **"Save again" and "Download a backup"** on the bar that appears when a change couldn't be saved
  (e.g. the device is full): the records on screen are still in memory, so nothing is lost if
  you save again or back up before closing the tab.
- **Beta welcome note** on the first onboarding step of the beta build: the beta site keeps its own
  records, and where to send feedback.
- `scripts/perf/first-load.mjs`: first-screen timing on throttled phone profiles.
- Release tooling (no change to the app): a beta deploy workflow (`.github/workflows/deploy-beta.yml`,
  runs only for a `beta` branch and waits for approval), and the production workflow now deploys
  only from the default branch (an unused `main` trigger was removed). Docs: `docs/DEPLOYMENT.md`,
  `docs/RELEASE_CHECKLIST.md`, `docs/beta/` (feedback form, invitation).
- **Private beta build** (`npm run build:beta`): a "Beta" label, a "Send feedback" link when a form
  is configured, and the AI scanner refused at build time.
- Project documentation for continued development: `CLAUDE.md`, `PROJECT_STATUS.md`,
  `ROADMAP.md`, `BUG_TRACKER.md`, `QA_RESULTS.md`, `CHANGELOG.md`.
- Browser tests: an independent walk of all 17 lessons in every mode with practice-data
  isolation checks (`e2e/verify-lessons.spec.ts`), and a sweep of every screen with a realistic
  sample business, an empty account, missing records and dark mode (`e2e/audit-sweep.spec.ts`).

- When a screen, form or lesson fails to show, a message appears in its place (with Try again,
  Go to Overview or Reload, and technical details for a bug report) instead of a blank page. A
  lesson that fails can be paused, which leaves Practice Mode (SP-008).

- Demo mode now shows the signature features: a bulk lot split by value, a Max Bid plan and a
  bought pallet (Predicted vs. actual), sources with a sourcing trip and logged time, and a 25% tax
  set-aside. It applies to new demos and **Reset demo**; a demo you already have is never changed
  (SP-009).

- If a screen can't be loaded (for example StockPilot was updated since the tab was opened), it
  says so and offers a reload.

### Changed
- StockPilot opens faster: screens other than Overview are fetched the first time they're opened,
  so the first load is about 28% smaller (about 265 kB compressed instead of 369 kB) (SP-005).
- Development tools updated to fix security advisories (Vite 8.4.4, wrangler 4.176.0); no change
  to the app itself (SP-004).
- Dark mode: primary buttons are a slightly deeper blue (`#2e6fd4`) and the Practice badge text a
  little lighter, so both meet WCAG AA contrast (SP-003).
- The Demo and Practice banners use a slightly deeper purple, and Exit demo a darker button, so
  their text meets WCAG AA contrast in both themes (SP-014).
- On phones, an item without a photo shows a short coloured band instead of a screen-wide square,
  so its name and figures are visible straight away (SP-011).

### Fixed
- A private beta build is refused whenever it would turn on paid AI, including when its channel
  setting is overridden, and also when test-only hooks are on (SP-016). Not user-visible: it
  protects the beta site.
- "Adding a collectible" lesson now asks for the estimated market value in Reseller and Small
  business modes too, after opening More details (SP-006).
- A long "Next: …" lesson button on a lesson's last step wraps instead of running off a phone
  screen (SP-007).
- Pages for an item, lot, bid plan, payout, source or trip that no longer exists now have a page
  heading for screen readers; "Month not found" and "Year not found" link back to Monthly Close
  and Year-End Review (SP-010).
- Forms no longer show the previous form's values for a moment when opened, and typing straight
  after opening is never overwritten (SP-013).
- On phones, the lesson box no longer ends up covering the Overview cards it's explaining when they
  start off screen, or after going Back and then Next (SP-002).

## History of the stacked branches (open PRs #1–#15, not yet on the default branch)

The default branch (`claude/stockpilot-prototype`, deployed to GitHub Pages) is still at the
October 28, 2026 prototype. Everything below is in review as a stack of pull requests.

| PR | Branch | Summary |
| --- | --- | --- |
| #15 | `fix/tutorial-beta-readiness` | Tutorial beta readiness: financial lessons quote the page's own figures (Predicted vs. actual, Monthly Close), resume only offers lessons that can run, Escape no longer loses typing, practice writes blocked in a second tab, phone layout polish. See `docs/TUTORIAL_BETA_READINESS.md`. |
| #14 | `fix/tutorial-qa-round-1` | Tutorial QA round 1: Practice Mode data lock, one tab per lesson, interactive Max Bid and collector lessons. See `docs/TUTORIAL_QA_1.md`. |
| #13 | `feature/interactive-tutorial` | Learning Center and guided, hands-on lessons (17), practice dataset, `?` help icons. See `docs/LEARNING_CENTER.md`. |
| #12 | `fix/manual-beta-review-1` | First consolidated fix round from manual beta testing. See `docs/BETA_FIXES_1.md`. |
| #11 | `feature/tax-reserve-planning` | Tax set-aside and financial planning (reserves, set-aside ledger, obligations). See `docs/FINANCIAL_PLANNING.md`. |
| #10 | `feature/year-end-rollforward` | Year-end inventory roll-forward and accountant-ready summary. See `docs/YEAR_END.md`. |
| #9 | `feature/monthly-close` | Monthly Close checklist, inventory ledger and roll-forward, Controller's Report. See `docs/MONTHLY_CLOSE.md`. |
| #8 | `feature/profit-by-source` | Profit by source, sourcing trips, time tracking and profit per logged hour. See `docs/PROFIT_BY_SOURCE.md`. |
| #7 | `feature/predicted-vs-actual` | Predicted vs. actual for bulk lots, performance history, suggested adjustments. See `docs/PREDICTED_VS_ACTUAL.md`. |
| #6 | `feature/max-bid-calculator` | Max Bid Calculator with scenarios, saved plans, "I bought this lot". See `docs/MAX_BID.md`. |
| #5 | `feature/explainable-ai` | Assistant answers that show their calculation and records; optional AI rewording. See `docs/EXPLAINABLE_AI.md`. |
| #4 | `feature/payout-reconciliation` | eBay payout reconciliation from Transaction and Payout reports. See `docs/PAYOUT_RECONCILIATION.md`. |
| #3 | `feature/bulk-lots` | Bulk lot cost splitting, cent-exact, with lot page and audited edits. See `docs/BULK_LOTS.md`. |
| #2 | `feature/ai-scanner` | AI Inventory Scanner (private beta, off by default) plus trust and usability fixes. See `docs/AI_SCANNER.md`. |
| #1 | `fix/test-findings` | 12 fixes from testing the deployed prototype. |

## [0.1.0] — 2026-10-28 — `claude/stockpilot-prototype` (live on GitHub Pages)

- First public-pilot prototype: onboarding with three modes, Overview dashboards, inventory with
  photos, sales and profit, Count Check, CSV import/export, JSON backup/restore, demo data,
  rule-based Smart Insights, light/dark themes, phone layout, automatic Pages deployment.
