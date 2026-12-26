# StockPilot beta: release candidate 4 retest handoff for Claude Cowork

_Written 2026-12-26 by Claude Code, for Claude Cowork working in Luis's browser, and for Luis.
It contains no credentials, account IDs, email addresses or the feedback form's link. Keep the
report the same way: the repository is public._

> **Deployed 2026-12-26, together with voice entry** (`codex/voice-entry-beta`, one commit on top of
> RC4 `4e327ff`): build **`dc5925d-my4vwefl`**, approved by Luis. Claude Code's pre-deploy rerun and
> Part 0 didn't happen before it, so **step 2.1 (the update notice) can't be checked on this
> deploy**: keep a tab open before the next one. Voice has its own checklist,
> `docs/beta/VOICE_RETEST.md`. What Cowork has already checked is under "Status".

## Status

- **Deployed 2026-12-26, 20:42 UTC:** commit `dc5925d04225b793c0428420c389e349456035ea` (`beta`,
  `codex/voice-entry-beta` = `claude/beta-rc-4` @ `4e327ff` + voice entry), build
  **`dc5925d-my4vwefl`**, GitHub run 52005618614 (run 4, approved by Luis3377), new deployment
  address `https://a5f8bec8.stockpilot-beta.pages.dev`. The deploy log says "Feedback link
  inserted (1 place(s) in 1 file(s))"; the build log and the run's artifact hold only the stand-in.
- **Already checked by Cowork on the live beta (2026-12-26):** the build; Part 0 figures identical
  to the RC2/RC3 baseline; signed out goes to the sign-in; Send feedback present with the right link;
  the damaged-backup wording (3.1); SP-041 asks, keeps and discards, and an untouched form leaves
  without asking (4.1–4.3, 4.5). **Still to do:** 2.1 (not possible on this deploy, see above), 3.2–3.4
  (the clean-browser restore by hand), 4.4 and 4.6–4.8, 5.3, Part 6 (Payouts with the sample
  reports), 7.3, Part 8 (real iPhone, Luis) and the voice checklist.
- RC4 = RC3 + a plain message for a damaged backup, SP-041 (an unsaved Max Bid plan is lost without
  warning), a restore test in a clean browser (automated), and the feedback form's link added at
  deploy time from the secret `BETA_FEEDBACK_URL`. No stored record, database version (2) or backup
  format changes. Claude Code's checks are in `QA_RESULTS.md`.

## Goal

Check **independently**, as a person would, that:
1. the beta is still **private**;
2. it runs the **RC4 build**, still labelled **Beta**, with **no AI**;
3. the records already in the beta are **unchanged**;
4. a damaged backup is refused in plain words, and a good backup restores into a clean browser;
5. SP-041 is fixed, on a computer and on a phone;
6. **Send feedback** leads to the feedback form;
7. what earlier retests couldn't cover: the **update notice** in a tab left open, the **Payouts
   switches** with imported reports, and a **real iPhone** (Luis);
8. production is unchanged.

Test-only: you change no settings anywhere. Everything that saves is done in **demo mode**
(Settings → Demo mode → Try demo mode; Settings → Exit demo mode when finished) or in a **private
window** that is closed afterwards.

## Who does what, and hard rules

The same as `COWORK_RC2_RETEST_HANDOFF.md`: **[COWORK]**, **[LUIS]**, **[CHECK]**, **[STOP]**.
No settings changes in GitHub, Cloudflare, Zero Trust or the Pages project; no deploys, re-runs,
approvals or rollbacks; don't touch the scanner Worker or open the Anthropic console; production
is view-only; only made-up data; no tester contact; don't publish or fill in the feedback form; no
screenshots showing an email, a code or the form's link. If anything differs from this document,
**[STOP]** and report what you saw.

## Part 0. Before the deploy

1. **Figures (real records, look only).** In the beta, outside demo mode, write down: Overview
   **Inventory cost**, **Items in stock** and the number of items; Sales & Profit → **All time**
   **Revenue**, **Net profit** and the number of sales; the number of counts in Count Check's
   history; the number of closed months (Monthly close).
2. **Keep a tab open on RC3.** Leave one beta tab open (any screen, nothing typed) until Part 2.
3. **Download a backup** (Settings → Your data → Backup & restore → Download backup) and keep the file for Part 3.

## Part 1. Signed out: everything must ask for the sign-in

[COWORK] In a clean browser, open `https://stockpilot-beta.pages.dev`, `/version.json`,
`/manifest.webmanifest`, the new deployment's address `https://a5f8bec8.stockpilot-beta.pages.dev`,
the RC3 one `https://d0efa57c.stockpilot-beta.pages.dev`, and `https://check-790.stockpilot-beta.pages.dev`.
[CHECK] All show the sign-in page. Otherwise **[STOP]**.

## Part 2. Signed in: the new build, the update notice and the old records

1. [CHECK] **The tab from step 0.2:** switch to another tab for 5 minutes or more, then back (or
   leave it up to 30 minutes). It shows **"A new version is available"**. Reload it from the notice.
   _Not checkable for `dc5925d`: no tab was kept open on RC3. Do it at the next deploy._
2. [CHECK] `/version.json` shows `"build":"dc5925d-my4vwefl"`. Settings → About shows
   "Version 0.1.0 (build dc5925d-my4vwefl) · Private beta". Beta label in the header.
3. [CHECK] **No AI anywhere** (no "Scan with AI", no AI scanner settings, no "Explain with AI").
4. [CHECK] Every Part 0 figure is **exactly the same**. Any difference: **[STOP]**.

## Part 3. Backups (computer)

| # | Steps | Expected |
| --- | --- | --- |
| 3.1 | Make a damaged copy of the step 0.3 backup: open it in a text editor, delete the second half, save it as `damaged.json`. Settings → Your data → Backup & restore → **Restore from backup** → choose `damaged.json` | Exactly: "We couldn’t open this backup. The file may be incomplete or damaged. Please choose another StockPilot backup." No mention of JSON. The restore button stays unavailable. Nothing changes |
| 3.2 | In the same window, choose the whole step 0.3 backup instead; then **Cancel** (don't restore over the records) | Accepted: it shows the backup's date and what it holds (items, sales, photos, counts, bulk lots), matching Part 0. After Cancel, nothing changed |
| 3.3 | Open a **new private window**, sign in to the beta. On the welcome screen press **Restore a backup** (under "Already have StockPilot inventory somewhere else?") and choose the step 0.3 file; confirm | The app opens with the backup's records. Every Part 0 figure is the same in this window, the closed months are still closed (recording a sale dated in one is refused), and item photos show |
| 3.4 | Close the private window. In the main window, reread the Part 0 figures | Unchanged (the private window's copy is gone when it closes) |

## Part 4. SP-041: unsaved Max Bid plans (computer, then a phone or 390 px wide; demo mode)

| # | Steps | Expected |
| --- | --- | --- |
| 4.1 | Inventory → Max bid calculator → **New calculation**. Lot name "Pallet", **Buyer’s premium** 12. Click **Smart Insights** in the menu | "Discard what you’ve typed?" / "Nothing in this form has been saved yet.", with **Keep editing** and **Discard**. The screen hasn't changed |
| 4.2 | Press **Keep editing**; then try again and press **Esc** | Both times you stay, and "Pallet" and 12 are still there |
| 4.3 | Try again and press **Discard** | Smart Insights opens. Max bid calculator → New calculation is empty again; nothing was saved (no "Pallet" in the list) |
| 4.4 | New calculation, type a lot name; press the browser's **Back** button; then the page's own **Max bid plans** link | Each asks first; the address doesn't change until you choose Discard |
| 4.5 | New calculation, change nothing, leave. Then type a name, delete it again, leave | Leaves at once both times, no question |
| 4.6 | Save a plan "Test lot". Leave and come back: no question. Change its premium, leave | Asks. Choose Keep editing, press **Save**, then leave: no question |
| 4.7 | With unsaved typing, reload the page (computer) | The browser's own "Leave site?" question (its wording, not StockPilot's). Cancel keeps the typing. (Safari on iPhone never asks on reload: a known browser limit) |
| 4.8 | Repeat 4.1–4.3 on a phone (or 390 px wide), using the bottom menu | Same as on the computer; the question fits the screen, no sideways scrolling |
| 4.9 | Delete "Test lot", or exit demo mode | |

## Part 5. Feedback link (signed in)

| # | Steps | Expected |
| --- | --- | --- |
| 5.1 | Settings → **Feedback & problems** | A **Send feedback** button, beside Copy diagnostics |
| 5.2 | Check where it points (hover, or right-click → copy link, and compare it privately with the link you saved; **don't paste it anywhere**) | The feedback form's tester link, exactly. Opening it shows Google's "not published" page until Luis publishes the forms (B4a in `docs/RELEASE_CHECKLIST.md`): expected, not a defect |
| 5.3 | In a new private window, sign in: the welcome screen's note | "To share feedback or report a problem, go to Settings → Feedback & problems." Close the window |

## Part 6. Payouts with imported reports (computer, demo mode)

1. [COWORK] Download the three sample reports from the repository (made up, no real data):
   `src/marketplace/fixtures/ebay-transactions-2026-02.csv`, `ebay-transactions-2026-03.csv`,
   `ebay-payouts-2026-02.csv` (GitHub → the file → Download raw file), branch `claude/beta-rc-4`.
2. [COWORK] In demo mode: Sales & Profit → **Payouts** → **Import eBay report**, each file in turn.
3. [CHECK] The import says what it found before saving; after saving, the payouts list shows the
   payouts. Every switch and filter on the Payouts screen and a payout's detail screen changes what
   is shown, each label stays on **one line** at 1366 and 1024 px wide, and nothing scrolls sideways
   at 390 px. Sales figures are unchanged by the import (imports never change sales).
4. [COWORK] Exit demo mode.

## Part 7. Still works, and production unchanged

| # | Steps | Expected |
| --- | --- | --- |
| 7.1 | Demo mode: record a made-up sale with price, fee and shipping | Profit = price − cost − fee − shipping, to the cent |
| 7.2 | Last: exit demo mode; reread the Part 0 figures | All identical |
| 7.3 | `https://luis3377.github.io/StockPilot/` (view only); GitHub → Actions | Loads as before, no Beta label; no new "Deploy to GitHub Pages" run |

## Part 8. Real iPhone (Luis)

[LUIS] On an iPhone, in Safari and as a Home Screen app: `docs/MANUAL_TESTS_IOS.md`, plus 4.1–4.3
above. Report the iPhone model, iOS version and anything that looks wrong.

## Report back (paste into a Claude Code session; no emails, codes, IDs, tokens or the form's link)

```text
Part 0  figures: inventory cost = ; items in stock = ; items = ; revenue = ; net profit = ; sales = ; counts = ; closed months = 
Part 1  main = ; version.json = ; manifest = ; new deployment = ; d0efa57c = ; check-790 = 
Part 2  update notice in the old tab = (after how long: ); build = <value>; About = <text>; Beta label = ; AI absent = ; figures identical = yes/no (differences: )
Part 3  3.1 = (message text: ); 3.2 = ; 3.3 = (figures same: ; closed months refuse: ; photos: ); 3.4 = 
Part 4  4.1 = ; 4.2 = ; 4.3 = ; 4.4 = ; 4.5 = ; 4.6 = ; 4.7 = ; 4.8 = (device or width: ) 
Part 5  5.1 = ; 5.2 = matches yes/no; 5.3 = 
Part 6  imports = ; switches = ; one-line labels = ; 390 px = ; sales unchanged = 
Part 7  7.1 = (profit shown = , expected = ); 7.2 = ; 7.3 = 
Part 8  iPhone model / iOS = ; Safari = ; Home Screen app = ; notes = 
Errors or anything unexpected (exact text, which screen): <describe or "none">
```

Problems go to Claude Code with the exact steps and text. Nothing is fixed in the live beta
directly; a fix comes as a new release candidate, deployed only after Luis approves it.
