# StockPilot beta: release candidate 2 retest handoff for Claude Cowork

_Written 2026-12-25 by Claude Code, for Claude Cowork working in Luis's browser, and for Luis.
It contains no credentials, account IDs or email addresses. Keep the report the same way: the
repository is public._

## When to use it

Only **after** release candidate 2 (`claude/beta-rc-2`) has been deployed to the private beta.
That deploy isn't part of this pass. It needs, in order:

1. Luis's **"go" for a named commit** (the RC2 commit in `PROJECT_STATUS.md`) in a Claude Code session;
2. Claude Code moving the `beta` branch to that commit;
3. Luis **approving the run** in GitHub (environment `beta`).

Before step 2, do **Part 0** in the beta as it is now (build `d91e75b`), so the records saved under
the first beta can be compared afterwards.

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

## Part 0. Before the RC2 deploy: note the first beta's records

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
| The **new** RC2 deployment's own address (Cloudflare dashboard → `stockpilot-beta` → Deployments, view only) | Sign-in page |
| The first beta deployment's address (`https://6a34bb94.stockpilot-beta.pages.dev`) | Sign-in page |
| `https://check-789.stockpilot-beta.pages.dev` (doesn't exist) | Sign-in page |

[CHECK] All show the sign-in page. Otherwise **[STOP]**.

## Part 2. Signed in: the new build, and the old records

1. [CHECK] The tab left open in Part 0 shows **"A new version is available"** when you switch back
   to it (it also checks every 30 minutes). Choose to reload.
2. [CHECK] `https://stockpilot-beta.pages.dev/version.json` shows `"build":"<first 7 characters of
   the approved RC2 commit>-…"`. Write down the whole value.
3. [CHECK] The figures from Part 0 are **exactly the same** (inventory cost, items, revenue, net
   profit, number of sales, counts). Any difference: **[STOP]**.
4. [CHECK] Beta label in the header; Settings → About shows "Version 0.1.0 (build …) · Private beta"
   and the words **"Early version"**, and nowhere "prototype".
5. [CHECK] **No AI anywhere**: no "Scan with AI", no AI scanner settings, no AI explain button.
6. [CHECK] Open the console (F12 → Console) and reload: **no** error about `manifest.webmanifest`
   (SP-022). F12 → Application → Manifest shows the name **StockPilot** and its icons. Don't install
   the app unless Luis asks.

## Part 3. Retest each defect (computer, made-up data)

Use the records from Part 0, or a fresh made-up item where a step says so. Record pass/fail and the
exact text of any message.

| # | Defect | Steps | Expected |
| --- | --- | --- | --- |
| 3.1 | SP-018 | Add item "Comma test", cost per item `12,50`, Add item | The form stays open with "isn't a clear amount. Use a period for cents, like 12.50…"; nothing is saved |
| 3.2 | SP-018 | Same form: cost `1,250`, then save | Saved as **$1,250.00** (US thousands still work) |
| 3.3 | SP-018 | Inventory → Import CSV, a file with the lines below (save them as `rc2-test.csv`) | Row "Good" is ready with its cost **$1,234.50** shown in the preview; row "Comma" is listed as a problem ("isn't a clear amount") |
| 3.4 | SP-028 | Add item, Quantity `1e3` | "Enter a number, like 3."; the field still shows `1e3` |
| 3.5 | SP-028 | Count Check → Start counting → in one row's count box type `1.5`, press Enter | "Enter a whole number, like 3."; the box still shows `1.5` (it used to count 15) |
| 3.6 | SP-028 | Settings → Alerts → "Slow-moving after": `1.5`, click elsewhere | "Enter a whole number"; reload: still 60 (or what it was) |
| 3.7 | SP-021 | Record a sale dated next month | Refused: "The sale date can’t be in the future. Today is …"; the date picker stops at today |
| 3.8 | SP-021 | Add item with a purchase date next month | Refused with the same kind of message |
| 3.9 | SP-019/020 | Only if it's **after 6 PM Central / 4 PM Pacific** now: Insights → Sourcing Performance → Time log, start the timer, stop and save | The entry has **today's** date and counts in "This month". Before that time: write "not checkable now" |
| 3.10 | SP-020 | Inventory → **Max bid calculator** → make and save a plan | "updated" shows **today's** date |
| 3.11 | SP-023 | Add item, type a name, press **Esc** | "Discard what you’ve typed?" appears. **Keep editing** returns to the form with the name. ✕ and Cancel ask too. **Discard** closes it; reopened, it's empty |
| 3.12 | SP-023 | Add item, type nothing, press Esc | Closes at once, no question |
| 3.13 | SP-025 | Count Check: count one item **1 below** and another **2 above** what's recorded; Review differences, choose reasons, apply. Then Sales & Profit → All time | The card says **"Net inventory gain"** when found units are worth more than the missing ones (or "loss" when less) |
| 3.14 | SP-026 | Settings → **Erase all data** (don't confirm! never choose "Erase everything") | The button is enabled and the confirmation lists every kind of record stored; choose **Cancel** |
| 3.15 | SP-027 | Open any dialog on the computer | There's space (about 12 px) below its buttons |
| 3.16 | Notifications | Record a sale; while its message shows, open Add item | The message sits at the top, never over the dialog's buttons |
| 3.17 | SP-032 | Record sale | The first focus is on **Item sold**, not on ✕ |
| 3.18 | SP-032 | Sales & Profit → Year-End Review | Opens on a year with sales to review (this year for new records) |
| 3.19 | SP-032 | Overview → Discrepancies, in records with no count and no documented adjustment (only checkable if Part 0's records have none) | "No count yet" (otherwise "Nothing missing" or the missing amount) |
| 3.20 | SP-032 | Settings → Demo mode → **Try demo mode**, then Sales & Profit → Financial Planning → history | Amounts show "$" (for example **$150.00**). Then Settings → **Exit demo mode** |
| 3.21 | SP-032 | Inventory → **Max bid calculator** | No mention of an AI scanner |

`rc2-test.csv` for 3.3 (three lines, plain text):

```text
name,quantity,unit_cost
Good,1,"1,234.50"
Comma,1,"12,50"
```

Don't confirm the import (choose Cancel) unless Luis wants the "Good" item added.

## Part 4. Narrow screens and modes (SP-024, SP-031)

Use Chrome's device toolbar (F12 → the phone/tablet icon → Responsive) at the widths below.

| # | Steps | Expected |
| --- | --- | --- |
| 4.1 | 320 px, Reseller: Overview, Inventory, Count Check (start card), Sales, Settings | No sideways scrolling; the **Beta** label is visible and not covered; on Count Check, "Everything", "A category" and "A location" each sit inside their own choice (at 320 px "A location" goes on a second row), no word running into the next (SP-033) |
| 4.2 | 320 px: switch to **Small business** (header mode menu), same screens | No sideways scrolling; Beta visible; the menu says "Business"; a message says new items get a low-stock alert at 5 |
| 4.3 | 360 px | The header shows the full name **StockPilot**, not cut off, in all three modes (SP-033) |
| 4.4 | 375 and 390 px, Max Bid with a saved plan; Sales → Payout reconciliation | No sideways scrolling |
| 4.5 | Switch to **Collector** (sales tracking off). Overview | "Get started" talks about values, not sales |
| 4.6 | Collector, Smart Insights | No "Sitting the longest", no "asking price", no "sales records"; suggested questions are about the collection |
| 4.7 | Switch back to the mode Luis uses | Records unchanged (Part 0 figures) |

## Part 5. What worked before still works (short)

| # | Steps | Expected |
| --- | --- | --- |
| 5.1 | Record a made-up sale with price, fee and shipping | Profit = price − cost − fee − shipping, to the cent |
| 5.2 | Learning Center: one lesson to the end | Finishes; your own records identical afterwards |
| 5.3 | Settings → Download backup, then **Check a backup file** with it | "Backup downloaded and checked"; the check lists the contents and changes nothing |
| 5.4 | Reload; close the tab and reopen | Still signed in; records still there |
| 5.5 | Keyboard only: Tab to Add item, Enter, Esc | Reachable, focus visible |

## Part 6. Production is unchanged (view only)

[CHECK] `https://luis3377.github.io/StockPilot/` loads as before, without a Beta label; the beta's
records aren't there; GitHub → Actions has no new "Deploy to GitHub Pages" run.

## Part 7. Phone (Luis, separately; optional)

`docs/MANUAL_TESTS_IOS.md`, plus on the phone: 4.1 and 3.11 (with the on-screen ✕), and check that
messages don't cover dialog buttons.

## Report back (paste into a Claude Code session; no emails, codes, IDs or tokens)

```text
Part 0  Before: inventory cost = ; items in stock = ; items = ; revenue = ; net profit = ; sales = ; counts = 
Part 1  Signed out: main = ; /version.json = ; /manifest.webmanifest = ; RC2 deployment address = ; first deployment address = ; check-789 = 
Part 2  New-version notice in old tab = yes/no; version.json build = <value>; figures identical to Part 0 = yes/no (differences: )
        Beta label = ; About = <text>; "prototype" absent = ; AI absent = ; manifest error absent = ; manifest name/icons = 
Part 3  3.1 = ; 3.2 = ; 3.3 = ; 3.4 = ; 3.5 = ; 3.6 = ; 3.7 = ; 3.8 = ; 3.9 = (or not checkable now); 3.10 = ; 3.11 = ; 3.12 = ;
        3.13 = (label shown: ); 3.14 = ; 3.15 = ; 3.16 = ; 3.17 = ; 3.18 = (year shown: ); 3.19 = ; 3.20 = ; 3.21 = 
Part 4  4.1 = ; 4.2 = ; 4.3 = ; 4.4 = ; 4.5 = ; 4.6 = ; 4.7 = 
Part 5  5.1 = (profit shown = , expected = ); 5.2 = ; 5.3 = ; 5.4 = ; 5.5 = 
Part 6  Production unchanged = ; no Beta label = ; beta records absent = ; no new production deploy = 
Part 7  iPhone = not done / <results>
Errors or anything unexpected (exact text, which screen): <describe or "none">
```

Problems go to Claude Code with the exact steps and text. Nothing is fixed in the live beta
directly; a fix comes as a new release candidate, deployed only after Luis approves it.
