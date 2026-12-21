# Release readiness checklist

_For the owner and Claude. Work through it top to bottom: each part has to be complete before the
next one starts. **Owner** items need your login or decision; **Claude** items are done in a
session and recorded in `QA_RESULTS.md`. Status as of 2026-12-21._

## A. Before you test the beta yourself

| # | Item | Who | Status |
| --- | --- | --- | --- |
| A1 | Full browser suite green on the beta branch, desktop and iPhone 13 | Claude | Done: suite #5 on `07810e8` (391 passed; the 4 failures were SP-015, fixed in `e3f8c0e` and rerun green). Rerun on the commit that ships |
| A2 | Unit tests, typecheck and build (`npm run check`) | Claude | Done (455 tests) |
| A3 | Upgrade check: data saved by the live version opens unchanged (`scripts/upgrade-check/run.sh`) | Claude | Rerun on the commit that ships |
| A4 | The beta build can't turn on the AI scanner (build refuses `VITE_SCAN_API_URL`; workflow checks it) | Claude | Done |
| A5 | Beta hosting set up: Cloudflare account, Pages project, API token, GitHub `beta` environment (`docs/DEPLOYMENT.md`, "What needs you" items 2–5) | Owner | Open |
| A6 | Cloudflare Access in front of the beta, with only your email on the list at first (item 6; section 3, step 5) | Owner | Open |
| A7 | First beta deploy: Claude pushes the `beta` branch **after your "go"**; you approve the run in GitHub Actions | Owner → Claude | Open |
| A8 | Check the gate: a private window shows the Cloudflare sign-in, not StockPilot; the `*.stockpilot-beta.pages.dev` preview addresses are blocked too (`DEPLOYMENT.md` section 3, step 5, "Check") | Owner | Open |

## B. Go / no-go before inviting testers

| # | Item | Who | Status |
| --- | --- | --- | --- |
| B1 | You've used the beta for real (`docs/BETA_TESTER_GUIDE.md`, "What we'd like you to try"), including backup → Restore from backup | Owner | Open |
| B2 | Manual pass on a real iPhone, Safari and Home Screen app (`docs/MANUAL_TESTS_IOS.md`) | Owner | Open |
| B3 | Feedback form created with the script, reviewed, **opened** for responses; its tester link given to Claude (`docs/beta/FEEDBACK_FORM.md`) | Owner | Open |
| B4 | Claude sets `BETA_FEEDBACK_URL` (repo variable, with your OK) and redeploys; **Settings → Feedback & problems → Send feedback** opens the form | Owner → Claude | Open |
| B5 | Placeholders filled in the tester guide and invitation (`docs/beta/INVITE_EMAIL.md`): beta address, your reply email | Owner | Open |
| B6 | No open S1 or S2 in `BUG_TRACKER.md` | Claude | Done (none open) |
| B7 | Testers' emails added to the Access allow list | Owner | Open |
| B8 | **Your "go" to invite.** You send the invitations yourself; Claude never contacts testers | Owner | Open |

## C. During the beta

- Read form responses daily in week 1; paste new ones into a session for triage
  (`docs/beta/FEEDBACK_FORM.md`, "Reporting process").
- Any S1 (wrong money, data loss, crash on a main path): stop inviting until it's fixed.
- Fixes go through a PR with CI → merge into the beta branch → deploy after your approval.
- Never roll the beta back to an older build without checking `docs/VERSION_GUARD.md`: an older
  build may not read records saved by a newer one.

## D. Before the production release

| # | Item | Who | Status |
| --- | --- | --- | --- |
| D1 | **Production deploy gate on** (required reviewer on `github-pages`; `DEPLOYMENT.md` section 1) | Owner | Open: do this first, before any merge into the default branch |
| D2 | Beta wrap-up done; every S1/S2 found in the beta fixed and retested | Claude | — |
| D3 | Version guard reviewed and merged into the release branch (`docs/VERSION_GUARD.md`, branch `claude/version-guard`) | Owner decision → Claude | Prepared, not merged |
| D4 | PRs #1–#16 merged in order (`docs/INTEGRATION_PLAN.md`); CI green on the final branch | Owner authorizes → Claude | Not started: needs your authorization |
| D5 | Full browser suite, upgrade check and version-guard check on the exact commit to release | Claude | — |
| D6 | `CHANGELOG.md` has the release notes; `README.md` matches what ships | Claude | — |
| D7 | Merge into the default branch, then **approve the deploy** in GitHub Actions | Owner | — |
| D8 | After the deploy: open the live site in a normal window and in an existing tab with old data; both show your records; a backup downloads and checks | Owner + Claude | — |
| D9 | Rollback plan ready: redeploy the previous good commit through the same gate. Don't roll back past the version guard once it's live (`docs/VERSION_GUARD.md`) | Claude | Documented |

## What stays off

- The AI scanner and Worker (no paid AI, no secrets) until you decide otherwise.
- Any automatic copying of data between the live site and the beta: moving data is always backup
  → Restore from backup, done by the person who owns the data.
