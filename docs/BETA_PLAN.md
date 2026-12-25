# Private beta plan (5–10 testers)

_For the owner. Status: decisions made (2026-12-20): a separate, access-restricted beta site and a
private feedback form. Everything Claude can prepare is done; what's left needs your accounts
(`docs/DEPLOYMENT.md`, "What needs you"). The go/no-go list is `docs/RELEASE_CHECKLIST.md`.
Tester-facing instructions: `docs/BETA_TESTER_GUIDE.md`; invitation: `docs/beta/INVITE_EMAIL.md`._

## Goals

1. **Trust:** do testers' own figures (profit, cost of goods, lot splits, max bid) match what
   StockPilot shows? Any mismatch is a release blocker.
2. **Data safety:** does anyone lose data (cleared storage, iPhone Safari, switching devices),
   and do they understand backups?
3. **First run:** can a new user add items and record a sale without help, in each mode?
4. **Value:** which features would they pay for, and what's missing?

## Who to recruit

Aim for a mix, at least two per mode: resellers (eBay/Poshmark/Mercari; one who buys lots or
storage units), collectors (cards, sneakers or games), small businesses with physical stock. At
least three on iPhone, three on Android or desktop Chrome. Prefer people who'll enter real records.

## Before inviting anyone (checklist)

| # | Item | Owner | Status |
| --- | --- | --- | --- |
| 1 | Hosting decided and set up: separate beta site on Cloudflare Pages behind Access (`DEPLOYMENT.md`) | Owner | Done: set up 2026-12-24 by Cowork and the owner (`docs/beta/COWORK_INFRA_HANDOFF.md`); first deploy approved 2026-12-25 |
| 2 | Full e2e suite green on the release branch, both projects | Claude | Done: suite #5 + SP-015 rerun (see `QA_RESULTS.md`); rerun on the commit that ships |
| 3 | Upgrade test: data from the Oct 28 version opens unchanged | Claude | Done: `scripts/upgrade-check/run.sh` passed (rerun on the final branch) |
| 4 | Dev-dependency advisories patched (SP-004) | Claude | Done: `npm audit` 0 in app and worker |
| 5 | Feedback channel: private form (decided). Questions and script ready (`docs/beta/FEEDBACK_FORM.md`); you create and open it | Owner | Prepared; creating it is open |
| 6 | Tester guide and invitation reviewed, placeholders filled (beta address, reply email) | Owner | Open |
| 7 | AI scanner stays off in the beta build | Claude | Done: the beta build refuses a scanner address, and the deploy workflow checks it |
| 8 | Manual pass on a real iPhone (Safari and Home Screen app): `docs/MANUAL_TESTS_IOS.md` | Owner or a tester | Open |

## Feedback channel (decided: a private form)

A Google Form with structured questions (`docs/beta/FEEDBACK_FORM.md`), opened from the app
(**Settings → Feedback & problems → Send feedback**) next to **Copy diagnostics**. Screenshots go
by email (an upload field would force a Google sign-in). Claude files confirmed defects in
`BUG_TRACKER.md` with the tester's details removed: the repo is public.

## Schedule (suggested, 3 weeks)

| When | What |
| --- | --- |
| Day 0 | Invite 5 testers with the guide. Ask them to back up after their first session. |
| Day 2–3 | Short check-in: did they get started? Anything blocking? Fix blockers within days. |
| Week 1 | Invite the remaining testers once no blocker is open. |
| Week 2 | Ask each tester to compare one month's profit with their own records (goal 1). |
| Week 3 | Wrap-up questions (below). Triage everything into the ROADMAP. |

Fixes during the beta go through PRs with CI and the deploy gate, never straight to the default
branch. Never roll back to the Oct 28 version (it would drop new records: see the integration plan).

## Wrap-up questions

The end-of-beta form (Form 2 in `docs/beta/FEEDBACK_FORM.md`, created by the same script) asks:
which mode and how many items; whether any figure looked wrong; whether they lost anything; how
easy it was to start; what they used most and never touched; the one thing that would make them
use it weekly; how likely they are to keep using it; and whether and how much they'd pay.

## Triage rules

- **Wrong money, data loss, or a crash on a main path:** S1, fix before inviting more testers.
- **A feature that doesn't work as documented:** S2, fix during the beta.
- **Confusing or cosmetic:** S3/S4, collect and batch.
- Ideas go to the ROADMAP with how many testers asked for them.
