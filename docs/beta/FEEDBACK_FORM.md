# Beta feedback form: questions, process, privacy

_For the owner. Status: **created 2026-12-26** (Cowork, in Luis's Google account): both forms
exist, **closed and unpublished**, responses going to a new spreadsheet. The tester link shows
"This document is not published" until the forms are published and opened, which is intended
until the beta starts. The link is kept out of this repository (it's public): it goes only into
the GitHub secret `BETA_FEEDBACK_URL`, which Cowork set on the `beta` environment on 2026-12-26 with
Luis's OK. The next beta deploy puts it in the app._

## How to create it (5 minutes, free)

1. Go to **script.google.com** → **New project**. Paste the contents of
   `docs/beta/create-feedback-form.gs` over the sample code and save.
2. Choose the function **`createStockPilotBetaForms`** and press **Run**. Google asks you to allow
   the script to create forms and a spreadsheet in your Drive. These are your own files; nothing is
   shared.
3. Open **Execution log**. It lists, for each form, the **edit link** (yours) and the **tester
   link**. A response spreadsheet is created too.
4. Look the forms over. Store the feedback form's **tester link** as the **secret**
   `BETA_FEEDBACK_URL` on the GitHub `beta` environment (`docs/DEPLOYMENT.md`, section 3 step 5),
   never in a file, message or commit. The next beta deploy puts it behind the app's
   **Settings → Feedback & problems → Send feedback** button.
5. **Before inviting testers**, open each form → **Publish** and turn on Responses → **Accepting
   responses**. Until then the button leads testers to Google's "not published" page. Check the
   button on the live beta afterwards (`docs/RELEASE_CHECKLIST.md`, B3–B4).

Forms are private: only people with the link can respond, only you see responses, and the form
doesn't collect email addresses (testers add one only if they want a reply).

## Form 1: "StockPilot private beta: feedback & problems"

Used any time during the beta. About 2 minutes to fill in.

| # | Question | Type | Required |
| --- | --- | --- | --- |
| 1 | What are you reporting? Something went wrong · A figure looks wrong (money, counts, profit) · I lost data, or think I might have · Something was confusing · An idea or request · General feedback | Multiple choice | Yes |
| 2 | How much does it affect you? It stops me using StockPilot · It gets in my way, but I can work around it · Minor or cosmetic · Not a problem, just an idea | Multiple choice | Yes |
| 3 | Which part of StockPilot? Items · Sales & profit · Bulk lots · Max Bid · eBay payouts · Sourcing & time · Monthly close · Year-end · Planning & tax set-aside · Count check · Insights & assistant · Learning Center · Backup, restore, import & export · Settings · Other | Checkboxes | No |
| 4 | What were you trying to do? | Paragraph | Yes |
| 5 | What happened, and what did you expect instead? | Paragraph | Yes |
| 6 | Does it happen again if you repeat it? Every time · Sometimes · Only once · Haven't tried | Multiple choice | No |
| 7 | If you can repeat it: the steps, one per line | Paragraph | No |
| 8 | If a figure looked wrong: which figure, on which screen, what StockPilot showed and what you expected | Paragraph | No |
| 9 | Device: iPhone · iPad · Android phone · Android tablet · Windows computer · Mac · Other | Multiple choice | Yes |
| 10 | How you open StockPilot: Safari · Home Screen app (iPhone/iPad) · Chrome · Edge · Firefox · Samsung Internet · Other | Multiple choice | Yes |
| 11 | Mode: Reseller · Collector · Small business · Not sure | Multiple choice | No |
| 12 | Diagnostics: **Settings → Feedback & problems → Copy diagnostics**, then paste here | Paragraph | No (asked for problems) |
| 13 | Screenshot: email it in reply to your invitation and say so here | Short text | No |
| 14 | May we contact you about this report? Yes · No | Multiple choice | Yes |
| 15 | If yes: your email | Short text | No |

**Why no file upload:** in Google Forms, an upload field makes every tester sign in with Google.
Screenshots go by email instead.

**Every question says what not to include:** names of customers, addresses, or anything you'd
rather keep private. Diagnostics never contain record contents (the app proves this with a test).
Testers are told never to send a backup file unless you ask, because a backup holds all their
records.

## Form 2: "StockPilot private beta: end-of-beta questions"

Sent in week 3 (from `docs/BETA_PLAN.md`). About 5 minutes.

1. Which mode did you mostly use? (multiple choice)
2. About how many items did you enter? None · 1–10 · 11–50 · 51–200 · More than 200
3. Did any figure ever look wrong? Which one? (paragraph)
4. Did you lose anything, or worry that you might? (paragraph)
5. How easy was it to get started? (scale 1–5)
6. What did you use most? What did you never touch? (paragraph)
7. What's the one thing that would make you use it every week? (paragraph)
8. How likely are you to keep using StockPilot? (scale 1–5)
9. Would you pay for it? No · Maybe · Yes (multiple choice), then: what would it need to have, and what price would feel fair? (paragraph)
10. Anything else? (paragraph)

## Reporting process

| Step | Who | When |
| --- | --- | --- |
| Tester sends Form 1 (Settings → Feedback & problems → Send feedback, with diagnostics pasted) | Tester | Any time |
| Read new responses (the response spreadsheet) | Owner | Daily in week 1, then every 2–3 days |
| Paste the new rows into a Claude session ("triage these beta reports") | Owner | Same day for "stops me" or "lost data" |
| Reproduce, assign severity, file in `BUG_TRACKER.md` **with tester details removed** (the repo is public) | Claude | Within a day |
| Fix on a `claude/…` branch through a PR with CI; deploy to the beta after your approval | Claude → Owner | S1 within days, S2 during the beta |
| Reply to the tester if they asked for contact | Owner | When fixed, or if more detail is needed |

**Severity** (as in `docs/BETA_PLAN.md`):
- **S1:** wrong money, data loss, or a crash on a main path. Pause new invitations until it's fixed.
- **S2:** a feature that doesn't work as documented.
- **S3/S4:** confusing or cosmetic.
- Ideas go to `ROADMAP.md`, with how many testers asked for them.

**"I lost data" reports are urgent.** Ask the tester **not** to clear anything or reinstall, to
keep the tab open, and to download a backup (Settings) if the app still opens. Ask for
diagnostics. Their records are usually still in the browser.

**Privacy:** tester names and emails stay in your Google Drive. Nothing from a response goes into
GitHub except the reproduced defect in neutral words.
