# StockPilot beta: post-deployment test handoff for Claude Cowork

_Written 2026-12-25 by Claude Code, for Claude Cowork working in Luis's browser, and for Luis.
Use it after the first beta deploy (build `d91e75b`) has finished. It contains no credentials,
account IDs or email addresses. Keep the report the same way: the repository is public._

## Goal

Check **independently**, as a person would, that:
1. the beta is still **private**: every address asks for the Cloudflare sign-in when signed out;
2. after signing in, the beta is **StockPilot build `d91e75b`**, labelled **Beta**, with **no AI
   features**, and its main paths work on a computer;
3. **production is unchanged**.

This is a **test-only** pass: you change no settings anywhere.

## Who does what

| Tag | Meaning |
| --- | --- |
| **[COWORK]** | You do it in the browser, once Luis has said this test pass may start |
| **[LUIS-AUTH]** | Luis signs in himself (he receives and enters the Cloudflare code) |
| **[CHECK]** | Must pass; record the result |
| **[STOP]** | Stop, tell Luis at once, and don't work around it |

## Hard rules

- **No settings changes:** GitHub, Cloudflare, Zero Trust (applications, policies, login methods,
  session length) and the Pages project stay exactly as they are. Never add an email to the Access
  policy.
- **No deploys:** don't upload anything, re-run or approve a workflow, create branches, or roll
  back a deployment.
- **Don't touch the scanner Worker** (`stockpilot-scanner`) or open the Anthropic console.
- **Production is view-only:** you may open `https://luis3377.github.io/StockPilot/` to look at it,
  but don't add, edit, import, restore or erase anything there.
- **Only made-up data in the beta:** use demo data or invented items. Never type Luis's real
  inventory, names, addresses or emails into the beta.
- **No tester contact, no feedback forms:** don't open, create or publish forms; don't email anyone.
- **No screenshots** of a page that shows an email address or a sign-in code. Screenshots of
  StockPilot screens with made-up data are fine, but don't put them in the repository.
- If anything looks wrong or different from this document, **[STOP]** and report what you saw.

## Before you start

- Luis confirms in the conversation that this test pass may start.
- You need two browsers or profiles:
  - **A clean one** with no Cloudflare session (a fresh browser profile, or one you've never
    signed in to the beta with) for the signed-out checks;
  - **Luis's** for the signed-in tests.
- The first deploy's own address is **`https://6a34bb94.stockpilot-beta.pages.dev`** (from the
  deploy log). From the Cloudflare dashboard (**view only**): Workers & Pages → `stockpilot-beta` →
  **Deployments**, confirm the newest deployment has that address, and note the placeholder's
  older deployment address. Don't
  click anything that changes the project (no Rollback, Delete, Retry or settings).

## Part 1. Signed out: everything must ask for the sign-in

[COWORK] In the **clean** browser, open each address:

| Address | Expected |
| --- | --- |
| `https://stockpilot-beta.pages.dev` | Cloudflare Access sign-in page ("StockPilot Beta") |
| `https://stockpilot-beta.pages.dev/index.html` | Sign-in page |
| `https://stockpilot-beta.pages.dev/version.json` | Sign-in page (**not** a line of text) |
| `https://stockpilot-beta.pages.dev/manifest.webmanifest` | Sign-in page |
| The newest deployment's own address (`https://6a34bb94.stockpilot-beta.pages.dev`) | Sign-in page |
| The placeholder deployment's address | Sign-in page |
| `https://main.stockpilot-beta.pages.dev` | Sign-in page |
| `https://check-456.stockpilot-beta.pages.dev` (doesn't exist) | Sign-in page |

[CHECK] All eight show the sign-in page. If **any** shows StockPilot, the placeholder or a line
of text, **[STOP]** and tell Luis immediately which address.

Optional, for Luis in a terminal: `curl -sI -A stockpilot-check https://stockpilot-beta.pages.dev/version.json`
answers `302` with a `location` on `stockpilot-beta.cloudflareaccess.com`.

## Part 2. Signed in: the right build, labelled Beta, without AI

1. [LUIS-AUTH] In Luis's browser, open `https://stockpilot-beta.pages.dev` and sign in: Luis types
   his email and the code he receives. Don't read the code or the email aloud.
2. [CHECK] StockPilot's welcome screen appears (not the placeholder), with a **Beta** label next to
   the StockPilot name and the note "Thanks for testing the StockPilot private beta."
3. [CHECK] Open `https://stockpilot-beta.pages.dev/version.json` in the same browser: it shows
   `"build":"d91e75b-…"`. Write down the whole build value.
4. [COWORK] On the welcome screen choose **Reseller Mode** → **Continue** → **Explore with demo
   data**. Then:
   - [CHECK] The header shows the **Beta** label on every screen you visit.
   - [CHECK] **No AI anywhere:** no "Scan with AI" button on the Overview or Inventory screens; no
     "AI scanner" section in Settings; no button to have an answer explained by AI on the Insights
     screen.
   - [CHECK] Settings → **About StockPilot** shows "Version 0.1.0 (build d91e75b-…) · Private beta".
   - [CHECK] Settings → **Feedback & problems** shows **Copy diagnostics** and **no** "Send feedback"
     button (the form isn't connected yet; that's expected).
5. [COWORK] Leave the demo: Settings → **Demo mode** → **Exit demo mode** ("Left demo mode"), so
   the next part uses the empty real records of this beta browser.

## Part 3. Main paths on a computer (made-up data only)

Do these in Luis's browser, signed in, on the beta. Record pass/fail for each, and the exact text
of any error.

| # | Steps | Expected |
| --- | --- | --- |
| 3.1 | Add three made-up items (name, quantity, what you paid) | They appear in Inventory with the right totals |
| 3.2 | Record a sale of one item, with a sale price, a fee and shipping | Sales & Profit shows that sale; the profit equals price − cost − fee − shipping, to the cent |
| 3.3 | Overview | Figures say which period they cover; no error messages |
| 3.4 | Learning Center → start any lesson, go two steps, leave it | The lesson box follows the page; leaving returns to your own (made-up) records unchanged |
| 3.5 | Settings → Backup & restore → **Download backup** | A file downloads; the message says "Backup downloaded and checked: …" |
| 3.6 | Settings → **Check a backup file** with that file | It lists what the file contains and changes nothing |
| 3.7 | Reload the page (and, separately, close the tab and open the beta again) | Still signed in; your made-up records are still there |
| 3.8 | Narrow the browser window to about 320 px wide | No sideways scrolling; the menu still works |
| 3.9 | Use only the keyboard (Tab, Enter, Esc) to open Add item and close it | Everything is reachable; focus is visible |

Optional (if Luis wants it): **Restore from backup** with the file from 3.5. It replaces the beta's
records with the file's after a confirmation: only do it with made-up records.

## Part 4. Production is unchanged (view only)

1. [COWORK] Open `https://luis3377.github.io/StockPilot/` in Luis's browser.
2. [CHECK] It loads as before, **without** a Beta label. Don't add or change anything.
3. [CHECK] The beta's made-up items from Part 3 are **not** there (the two sites keep separate
   records).
4. [CHECK] On GitHub (view only): Luis3377/StockPilot → **Actions**: there's no new "Deploy to
   GitHub Pages" run; **Settings → Environments → `github-pages`** still shows one deployment, the
   original.

## Part 5. Phone (Luis, separately; optional now)

The full iPhone pass is `docs/MANUAL_TESTS_IOS.md` (checklist item B2). It's Luis's: it needs his
phone and his sign-in. If Luis does part of it now, add his results to the report.

## What stays with Luis (not for this pass)

Adding testers' emails to the Access policy, inviting testers, creating and opening the feedback
form, turning on two-factor sign-in for Cloudflare, deciding about the idle scanner Worker, and
renewing the API token before **2027-03-24**.

## Report back (paste into a Claude Code session; no emails, codes, IDs or tokens)

```text
Part 1  Signed out (clean browser): main = sign-in/other; /index.html = ; /version.json = ; /manifest.webmanifest = ;
        newest deployment address = ; placeholder address = ; main. = ; check-456 = 
Part 2  Signed in: StockPilot shown (not placeholder) = yes/no; Beta label = yes/no; version.json build = <value>
        AI absent (no Scan with AI, no AI scanner settings, no AI explain) = yes/no
        Settings About = <text>; Send feedback button absent = yes/no; Copy diagnostics present = yes/no
Part 3  3.1 = pass/fail; 3.2 = pass/fail (profit shown = <amount>, expected = <amount>); 3.3 = ; 3.4 = ; 3.5 = ; 3.6 = ; 3.7 = ; 3.8 = ; 3.9 = 
Part 4  Production unchanged = yes/no; no Beta label = yes/no; beta records absent there = yes/no; no new production deploy = yes/no
Part 5  iPhone = not done / <results>
Errors or anything unexpected (exact text, which screen): <describe or "none">
```

Problems go to Claude Code with the exact steps and text; it fixes them in a new release candidate,
which deploys only after Luis approves it.
