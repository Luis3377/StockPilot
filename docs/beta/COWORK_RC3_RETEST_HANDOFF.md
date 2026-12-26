# StockPilot beta: release candidate 3 retest handoff for Claude Cowork

_Written 2026-12-26 by Claude Code, for Claude Cowork working in Luis's browser, and for Luis.
It contains no credentials, account IDs or email addresses. Keep the report the same way: the
repository is public._

> **Done 2026-12-26: PASS** (Cowork; results in `QA_RESULTS.md`, "Cowork's RC3 retest"). One new
> finding, SP-041 (an unsaved Max Bid plan is lost without warning), fixed in RC4. Step 3.8's
> expected text is corrected below.

## Status

- **Deployed 2026-12-26, 19:15 UTC** with Luis's "go" and approval: commit
  `020e760e7d777a2977c357b6e6ba8bb2bdde6739` (`claude/beta-rc-3`), build **`020e760-my4qxexo`**,
  GitHub run 51988986908, new deployment address `https://d0efa57c.stockpilot-beta.pages.dev`. Claude Code's checks before and
  after the deploy are in `QA_RESULTS.md`.
- RC3 changes no stored records and no data code; it fixes what the RC2 retest found
  (`BUG_TRACKER.md` SP-034 to SP-039).

## Goal

Check **independently**, as a person would, that:
1. the beta is still **private**;
2. it now runs the **RC3 build**, still labelled **Beta**, with **no AI**;
3. the records already in the beta are **unchanged** (same figures as before the deploy);
4. SP-034 to SP-039 are fixed;
5. production is unchanged.

A short, **test-only** pass: you change no settings anywhere. Everything that saves is done in
**demo mode** (Settings → Demo mode → Try demo mode; Settings → Exit demo mode when finished).

## Who does what, and hard rules

The same as `COWORK_RC2_RETEST_HANDOFF.md`: **[COWORK]**, **[LUIS-AUTH]**, **[CHECK]**, **[STOP]**.
No settings changes in GitHub, Cloudflare, Zero Trust or the Pages project; no deploys, re-runs,
approvals or rollbacks; don't touch the scanner Worker or open the Anthropic console; production
is view-only; only made-up data; no tester contact; no screenshots showing an email or a code. If
anything differs from this document, **[STOP]** and report what you saw.

## Part 0. Before you start (real records, look only)

In the beta, outside demo mode, write down: Overview **Inventory cost**, **Items in stock** and the
number of items; Sales & Profit → **All time** **Revenue**, **Net profit** and the number of sales;
the number of counts in Count Check's history. (If you did this before the deploy, use those:
Cowork recorded this baseline on RC2 before the deploy, on 2026-12-26.)

## Part 1. Signed out: everything must ask for the sign-in

[COWORK] In a clean browser, open `https://stockpilot-beta.pages.dev`, `/version.json`,
`/manifest.webmanifest`, the new deployment's address `https://d0efa57c.stockpilot-beta.pages.dev`, the RC2 one
`https://fd8b5dcf.stockpilot-beta.pages.dev`, and `https://check-790.stockpilot-beta.pages.dev`.
[CHECK] All show the sign-in page. Otherwise **[STOP]**.

## Part 2. Signed in: the new build and the old records

1. [CHECK] An open beta tab from before shows **"A new version is available"**; reload it.
2. [CHECK] `/version.json` shows `"build":"020e760-my4qxexo"`. Settings → About shows
   "Version 0.1.0 (build 020e760-my4qxexo) · Private beta". Beta label in the header.
3. [CHECK] **No AI anywhere** (no "Scan with AI", no AI scanner settings, no "Explain with AI").
4. [CHECK] Every Part 0 figure is **exactly the same**. Any difference: **[STOP]**.

## Part 3. Retest SP-034 to SP-039 (computer, demo mode)

Use a browser window about **1366 × 700** (or 1024 wide where it says so).

| # | Bug | Steps | Expected |
| --- | --- | --- | --- |
| 3.1 | SP-034 | Record sale; choose an item; leave **Sale price** empty; scroll to the bottom of the form; press **Record sale** | The form scrolls so the price field and its message are in view; the field has the cursor. Nothing is saved |
| 3.2 | SP-034 | Record sale; set the sale date to next month; scroll to the top; press **Record sale** | The date field and "can’t be in the future" message are scrolled into view and focused |
| 3.3 | SP-034 | Add item: name "Lamp", cost 12; open **More details**, set **Purchase date** to next month, close **More details**; press **Add item** | "More details" opens by itself; the date field and its message are in view and focused |
| 3.4 | SP-034 | Inventory → Max bid calculator → new plan: name "Pallet", **Buyer’s premium** `12,5`; scroll to the top of the page; press Save | The page scrolls to the premium field, shows why, and focuses it. Nothing is saved |
| 3.5 | SP-035 | At 1366 and at 1024 px wide: Count Check (the "Start counting" choices); Insights → Payouts (any switch); Sales & Profit period switch | Every switch label on **one line**. Count Check's search icon is centred in its box |
| 3.6 | SP-036 | Settings → Backups, if a backup was downloaded **yesterday** (e.g. during the RC2 retest), even less than 24 hours ago | Says **yesterday**, not "today". (Not checkable if there's no backup from yesterday: say so) |
| 3.7 | SP-037 | Record sale, Quantity `1e3`; then press **Record sale** | "Enter a number, like 3." in the field, **the same** after pressing (never "Quantity sold is required.") |
| 3.8 | SP-037 | Same with `1.5`, then `-2` | "Use a whole number, like 3." / "Must be at least 1." (a sale is at least one), the same before and after pressing. _Corrected 2026-12-26: this said "Can’t be negative.", which is the wording for fields that can be 0; the app was right (Cowork's retest)._ |
| 3.9 | SP-037 | An item with 5 in stock: Record sale, quantity `6`, press Record sale | "Only 5 of "…" are available — you entered 6." |
| 3.10 | SP-037 | Open an item → **Add stock**: quantity `1e3`, press Add; then change it to `2` | The message shows, then **goes away** as soon as you change the text |
| 3.11 | SP-038 | Add item: type a name, delete it again, press **Esc** | Closes **at once**, no "Discard?" question. Type a name and press Esc: it asks |
| 3.12 | SP-039 | Insights → Sourcing Performance → **Time log** → Start timer | "… · started Dec 26, 2026, 9:30 PM · running" style (month name), not 12/26/2026. Stop it and delete the entry, or exit demo mode |

## Part 4. Still works, and production unchanged

| # | Steps | Expected |
| --- | --- | --- |
| 4.1 | Demo mode: record a made-up sale with price, fee and shipping | Profit = price − cost − fee − shipping, to the cent |
| 4.2 | At 320–390 px wide (or a phone): Count Check and Add item | No sideways scrolling; switch choices may wrap onto two lines here, which is intended |
| 4.3 | Last: exit demo mode; reread the Part 0 figures | All identical |
| 4.4 | `https://luis3377.github.io/StockPilot/` (view only); GitHub → Actions | Loads as before, no Beta label; no new "Deploy to GitHub Pages" run |

## Report back (paste into a Claude Code session; no emails, codes, IDs or tokens)

```text
Part 0  figures: inventory cost = ; items in stock = ; items = ; revenue = ; net profit = ; sales = ; counts = 
Part 1  main = ; version.json = ; manifest = ; new deployment = ; fd8b5dcf = ; check-790 = 
Part 2  update notice = ; build = <value>; About = <text>; Beta label = ; AI absent = ; figures identical = yes/no (differences: )
Part 3  3.1 = ; 3.2 = ; 3.3 = ; 3.4 = ; 3.5 = ; 3.6 = (or not checkable); 3.7 = ; 3.8 = ; 3.9 = ; 3.10 = ; 3.11 = ; 3.12 = 
Part 4  4.1 = (profit shown = , expected = ); 4.2 = ; 4.3 = ; 4.4 = 
Errors or anything unexpected (exact text, which screen): <describe or "none">
```

Problems go to Claude Code with the exact steps and text. Nothing is fixed in the live beta
directly; a fix comes as a new release candidate, deployed only after Luis approves it.
