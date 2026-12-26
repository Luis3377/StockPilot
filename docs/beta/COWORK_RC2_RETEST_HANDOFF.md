# StockPilot beta: release candidate 2 retest handoff for Claude Cowork

_Written 2026-12-25 by Claude Code, for Claude Cowork working in Luis's browser, and for Luis.
It contains no credentials, account IDs or email addresses. Keep the report the same way: the
repository is public._

## Status: RC2 is deployed; Part 0 is done; do Parts 1 to 7

- **Deployed 2026-12-25** with Luis's "go" and approval: commit
  `f5261ab16a393763756829a4297cc1df7a830e8a` (`claude/beta-rc-2`), build **`f5261ab-my3espgm`**,
  GitHub run 51839463873, new deployment address `https://fd8b5dcf.stockpilot-beta.pages.dev`.
  Claude Code's checks before and after the deploy are in `QA_RESULTS.md`.
- **Part 0 was done before the deploy** (Cowork, 1:24 PM Central, build `d91e75b-my2j3v2t`). Its
  figures are copied below under "Baseline from Part 0"; Luis has the full report.
- The beta tab Part 0 left open on Overview is used in Part 2, step 1: **don't reload it before then**.

## Goal

Check **independently**, as a person would, that:
1. the beta is still **private**;
2. it now runs the **RC2 build**, still labelled **Beta**, with **no AI**;
3. the records saved under the first beta are **still there, unchanged**;
4. each defect from the first QA pass (SP-018 to SP-027) and the RC2 finds (SP-028 to SP-033) is
   fixed, as described in `BUG_TRACKER.md`;
5. what worked before still works;
6. **production is unchanged**.

This is a **test-only** pass: you change no settings anywhere.

## Baseline from Part 0 (made-up test records, read 2026-12-25 on build `d91e75b-my2j3v2t`)

Every figure here must be **exactly** the same in RC2. Any difference: **[STOP]**.

| Figure | Baseline | Where |
| --- | --- | --- |
| Inventory cost | $4,047.28 | Overview |
| Items in stock (units on hand) | 39 | Overview and Inventory |
| Total number of items | 21 | Inventory |
| Items with stock left | 20 | Overview (one item has 0 units) |
| Revenue, all time | $103.99 | Sales & Profit |
| Net profit, all time | $17.31 | Sales & Profit |
| Number of sales | 4 (6 units) | Sales & Profit |
| Counts in Count Check history | 1 | Count Check |
| Cost of goods / selling expenses, all time | $57.52 / $29.16 (fees $13.66, shipping $15.50) | Sales & Profit |
| Profit margin and ROI | 16.6% and 30.1% | Sales & Profit |
| Total asking price | $4,311.95 | Inventory |
| The one past count | Dec 24, 2026, 11:43 PM: all items, 4 counted, 2 differences, 2 applied, net $18.20 | Count Check |
| Count adjustments | QA Candle −2 units (−$6.50, damaged); QA Desk Lamp +2 units (+$24.70, found extra) | Count Check / Sales & Profit |
| Low-stock products | 1 (QA Rookie Card, 1 left, alert at 2) | Overview / Insights |
| Mode, currency, theme; demo or practice | Small business, US dollar, System; off | Settings |

**One label changes on purpose:** RC1 called the net $18.20 a "Net documented inventory loss"; RC2
calls it a **gain** (SP-025). The amount must stay $18.20.

**Records the old defects affected stay exactly as saved** (RC2 corrects nothing by itself):
"QA future" and "QA future form" keep the purchase date **May 1, 2027**; "QA edge euro comma" and
"QA CSV euro" keep the cost **$1,250.00**; the one sourcing time entry keeps **December 25**.

**Fingerprints** (Part 0's method: sort each object's keys, drop undefined values, JSON, SHA-256,
first 6 bytes): RC2 changed nothing about how records are stored, so every group should match
Part 0 exactly, except **Daily value history**, which may gain a line for a later day (and with it
**All records together**). The database is still version 2.

## Keep the Part 0 records exactly as they are

So the baseline stays comparable, **nothing in this pass saves anything in the real records**.
Every step that saves (an item, a sale, a count, a plan, a time entry) is done in **demo mode**,
which keeps its own separate records: Settings → Demo mode → **Try demo mode**; when finished,
Settings → **Exit demo mode**. Steps marked "real records" only look, or end with **Cancel**.
Switching modes in Part 4 changes settings, not records; Part 4 says how to put them back.

## Who does what

| Tag | Meaning |
| --- | --- |
| **[COWORK]** | You do it in the browser, once Luis has said this test pass may start |
| **[LUIS-AUTH]** | Luis signs in himself (he receives and enters the Cloudflare code) |
| **[CHECK]** | Must pass; record the result |
| **[STOP]** | Stop, tell Luis at once, and don't work around it |

## Hard rules

The same as the first pass (`COWORK_POSTDEPLOY_TEST_HANDOFF.md`):

- **No settings changes** in GitHub, Cloudflare, Zero Trust or the Pages project. Never add an email
  to the Access policy.
- **No deploys:** don't upload, re-run, approve or roll back anything, or create branches.
- **Don't touch the scanner Worker** (`stockpilot-scanner`) or open the Anthropic console.
- **Production is view-only:** `https://luis3377.github.io/StockPilot/` may be opened, never changed.
- **Only made-up data in the beta.** Never type Luis's real inventory, names, addresses or emails.
- **No tester contact, no feedback forms.**
- **No screenshots** of a page that shows an email address or a sign-in code.
- If anything looks wrong or different from this document, **[STOP]** and report what you saw.

## Part 0. Before the RC2 deploy: note the first beta's records (done 2026-12-25)

[COWORK] In Luis's browser, signed in to the beta (still build `d91e75b`), in the records left from
the first QA pass (not demo data; if a demo banner shows, leave demo mode first):

1. Overview: write down **Inventory cost**, **Items in stock** and the **number of items**.
2. Sales & Profit → **All time**: write down **Revenue**, **Net profit** and the **number of sales**.
3. Count Check: write down how many counts are listed in its history.
4. Leave this tab **open** (it's used in Part 2).

If the beta has no records left, add two made-up items and one sale now, and note the same figures.

## Part 1. Signed out: everything must ask for the sign-in

[COWORK] In a **clean** browser (no Cloudflare session), open each address:

| Address | Expected |
| --- | --- |
| `https://stockpilot-beta.pages.dev` | Sign-in page |
| `https://stockpilot-beta.pages.dev/version.json` | Sign-in page (**not** a line of text) |
| `https://stockpilot-beta.pages.dev/manifest.webmanifest` | Sign-in page |
| The **new** RC2 deployment's own address, `https://fd8b5dcf.stockpilot-beta.pages.dev` | Sign-in page |
| The first beta deployment's address (`https://6a34bb94.stockpilot-beta.pages.dev`) | Sign-in page |
| `https://check-789.stockpilot-beta.pages.dev` (doesn't exist) | Sign-in page |

[CHECK] All show the sign-in page. Otherwise **[STOP]**.

## Part 2. Signed in: the new build, and the old records

1. [CHECK] The tab left open in Part 0 shows **"A new version is available"** when you switch back
   to it (it also checks every 30 minutes). Choose to reload.
2. [CHECK] `https://stockpilot-beta.pages.dev/version.json` shows `"build":"f5261ab-my3espgm"`.
   Write down the whole line.
3. [CHECK] Every figure in "Baseline from Part 0" is **exactly the same**, apart from the one
   label (the $18.20 now says gain). Any difference: **[STOP]**.
4. [CHECK] Beta label in the header; Settings → About shows
   "Version 0.1.0 (build f5261ab-my3espgm) · Private beta", and nowhere "prototype". (The words
   "Early version" belong to the standard build, not the beta.)
5. [CHECK] **No AI anywhere**: no "Scan with AI", no AI scanner settings, no AI explain button.
6. [CHECK] Open the console (F12 → Console) and reload: **no** error about `manifest.webmanifest`
   (SP-022). F12 → Application → Manifest shows the name **StockPilot** and its icons. Don't install
   the app unless Luis asks.
7. [CHECK] Real records, look only: Inventory → "QA future" and "QA future form" open and show
   purchase date **May 1, 2027**; open one's edit form, see the date, then **Cancel** (don't save).
   "QA edge euro comma" and "QA CSV euro" show cost **$1,250.00**. Insights → Sourcing Performance →
   Time log: the one entry still shows **December 25**. Any of these changed: **[STOP]**.
8. [CHECK, if you can] Repeat Part 0's fingerprints (read-only, same method). Expected: every group
   identical; Daily value history and All records together may differ only by a new day's line.

## Part 3. Retest each defect (computer, made-up data)

**Do Part 3 in demo mode** (Settings → Demo mode → Try demo mode), except **3.3** (preview only,
then Cancel; real records are fine), **3.14** (real records, Cancel) and **3.18** (real records,
look only). Exit demo mode at the end of Part 3. Record pass/fail and the exact text of any message.

| # | Defect | Steps | Expected |
| --- | --- | --- | --- |
| 3.1 | SP-018 | Add item "Comma test", cost per item `12,50`, Add item | The form stays open with "Use a period for cents, like 12.50. A comma can only separate thousands, like 1,250.00."; nothing is saved ("isn't a clear amount" is the CSV import's wording, 3.3) |
| 3.2 | SP-018 | Same form: cost `1,250`, then save | Saved as **$1,250.00** (US thousands still work) |
| 3.3 | SP-018 | Inventory → Import CSV, a file with the lines below (save them as `rc2-test.csv`) | Row "Good" is ready with its cost **$1,234.50** shown in the preview; row "Comma" is listed as a problem ("isn't a clear amount") |
| 3.4 | SP-028 | Add item, Quantity `1e3` | "Enter a number, like 3."; the field still shows `1e3`. (RC2 said "Enter a whole number" after pressing Add item; from RC3 the message is the same before and after, SP-037) |
| 3.5 | SP-028 | Count Check → Start counting → in one row's count box type `1.5`, press Enter | "Enter a whole number, like 3."; the box still shows `1.5` (it used to count 15) |
| 3.6 | SP-028 | Settings → Alerts → "Slow-moving after": `1.5`, click elsewhere | "Enter a whole number"; reload: still 60 (or what it was) |
| 3.7 | SP-021 | Record a sale dated next month | Refused: "The sale date can’t be in the future. Today is …"; the date picker stops at today |
| 3.8 | SP-021 | Add item with a purchase date next month | Refused with the same kind of message |
| 3.9 | SP-019/020 | Only if it's **after 6 PM Central / 4 PM Pacific** now: Insights → Sourcing Performance → Time log, start the timer, stop and save | The entry has **today's** date and counts in "This month". Before that time: write "not checkable now" |
| 3.10 | SP-020 | Inventory → **Max bid calculator** → make and save a plan | "updated" shows **today's** date |
| 3.11 | SP-023 | Add item, type a name, press **Esc** | "Discard what you’ve typed?" appears. **Keep editing** returns to the form with the name. ✕ and Cancel ask too. **Discard** closes it; reopened, it's empty |
| 3.12 | SP-023 | Add item, type nothing, press Esc | Closes at once, no question |
| 3.13 | SP-025 | **Demo mode.** Count Check: count one item **1 below** and another **2 above** what's recorded; Review differences, choose reasons, apply. Then Sales & Profit → All time. (In the real records, Part 2 already shows the $18.20 labelled a gain) | The card says **"Net inventory gain"** when found units are worth more than the missing ones (or "loss" when less) |
| 3.14 | SP-026 | Settings → **Erase all data** (don't confirm! never choose "Erase everything") | The button is enabled and the confirmation lists every kind of record stored; choose **Cancel** |
| 3.15 | SP-027 | Open any dialog on the computer | There's space (about 12 px) below its buttons |
| 3.16 | Notifications | Record a sale; while its message shows, open Add item | The message sits at the top, never over the dialog's buttons |
| 3.17 | SP-032 | Record sale | The first focus is on **Item sold**, not on ✕ |
| 3.18 | SP-032 | **Real records, look only.** Sales & Profit → Year-End Review (don't start, finalize or count anything) | Opens on **2026**, the year with sales to review |
| 3.19 | SP-032 | Overview → Discrepancies with no count yet | **Not checkable** with these records (a count exists) or the demo records: write "not checkable". The automated tests cover it |
| 3.20 | SP-032 | Demo mode: Sales & Profit → Financial Planning → history | Amounts show "$" (for example **$150.00**) |
| 3.21 | SP-032 | Inventory → **Max bid calculator** | No mention of an AI scanner |

`rc2-test.csv` for 3.3 (three lines, plain text):

```text
name,quantity,unit_cost
Good,1,"1,234.50"
Comma,1,"12,50"
```

Don't confirm the import (choose Cancel) unless Luis wants the "Good" item added.

## Part 4. Narrow screens and modes (SP-024, SP-031)

Use Chrome's device toolbar (F12 → the phone/tablet icon → Responsive) at the widths below. Real
records, look only. Before 4.1, write down Settings → **default low-stock alert** (switching to
Small business can fill in 5 when none is set), so 4.7 can put it back.

| # | Steps | Expected |
| --- | --- | --- |
| 4.1 | 320 px, Reseller: Overview, Inventory, Count Check (start card), Sales, Settings | No sideways scrolling; the **Beta** label is visible and not covered; on Count Check, "Everything", "A category" and "A location" each sit inside their own choice (at 320 px "A location" goes on a second row), no word running into the next (SP-033) |
| 4.2 | 320 px: switch to **Small business** (header mode menu), same screens | No sideways scrolling; Beta visible; the menu says "Business"; a message says new items get a low-stock alert at 5 |
| 4.3 | 360 px | The header shows the full name **StockPilot**, not cut off, in all three modes (SP-033) |
| 4.4 | 375 and 390 px, Max Bid with a saved plan; Sales → Payout reconciliation | No sideways scrolling |
| 4.5 | Switch to **Collector** (sales tracking off). Overview | "Get started" talks about values, not sales |
| 4.6 | Collector, Smart Insights | No "Sitting the longest", no "asking price", no "sales records"; suggested questions are about the collection |
| 4.7 | Switch back to **Small business**; if the default low-stock alert changed, set it back to what you wrote down | Settings as in Part 0; every baseline figure unchanged |

## Part 5. What worked before still works (short)

| # | Steps | Expected |
| --- | --- | --- |
| 5.1 | **Demo mode** (then exit it): record a made-up sale with price, fee and shipping | Profit = price − cost − fee − shipping, to the cent |
| 5.2 | Learning Center: one lesson to the end | Finishes; your own records identical afterwards |
| 5.3 | Settings → Download backup, then **Check a backup file** with it | "Backup downloaded and checked"; the check lists the contents and changes nothing |
| 5.4 | Reload; close the tab and reopen | Still signed in; records still there |
| 5.5 | Keyboard only: Tab to Add item, Enter, Esc | Reachable, focus visible |
| 5.6 | Last: demo mode off; reread every baseline figure (and the fingerprints, if you took them) | All identical to Part 0 (Daily value history may have a new line). Any difference: **[STOP]** |

## Part 6. Production is unchanged (view only)

[CHECK] `https://luis3377.github.io/StockPilot/` loads as before, without a Beta label; the beta's
records aren't there; GitHub → Actions has no new "Deploy to GitHub Pages" run.

## Part 7. Phone (Luis, separately; optional)

`docs/MANUAL_TESTS_IOS.md`, plus on the phone: 4.1 and 3.11 (with the on-screen ✕), and check that
messages don't cover dialog buttons.

## Report back (paste into a Claude Code session; no emails, codes, IDs or tokens)

```text
Part 0  Done 2026-12-25 (baseline above)
Part 1  Signed out: main = ; /version.json = ; /manifest.webmanifest = ; fd8b5dcf = ; 6a34bb94 = ; check-789 = 
Part 2  New-version notice in old tab = yes/no; version.json build = <value>; figures identical to the baseline = yes/no (differences: );
        $18.20 label = ; Beta label = ; About = <text>; "prototype" absent = ; AI absent = ; manifest error absent = ; manifest name/icons = ;
        future dates kept = ; $1,250.00 costs kept = ; time entry Dec 25 kept = ; fingerprints = (identical / differences: / not taken)
Part 3  3.1 = ; 3.2 = ; 3.3 = ; 3.4 = ; 3.5 = ; 3.6 = ; 3.7 = ; 3.8 = ; 3.9 = (or not checkable now); 3.10 = ; 3.11 = ; 3.12 = ;
        3.13 = (label shown: ); 3.14 = ; 3.15 = ; 3.16 = ; 3.17 = ; 3.18 = (year shown: ); 3.19 = ; 3.20 = ; 3.21 = 
Part 4  4.1 = ; 4.2 = ; 4.3 = ; 4.4 = ; 4.5 = ; 4.6 = ; 4.7 = 
Part 5  5.1 = (profit shown = , expected = ); 5.2 = ; 5.3 = ; 5.4 = ; 5.5 = ; 5.6 = 
Part 6  Production unchanged = ; no Beta label = ; beta records absent = ; no new production deploy = 
Part 7  iPhone = not done / <results>
Errors or anything unexpected (exact text, which screen): <describe or "none">
```

Problems go to Claude Code with the exact steps and text. Nothing is fixed in the live beta
directly; a fix comes as a new release candidate, deployed only after Luis approves it.
