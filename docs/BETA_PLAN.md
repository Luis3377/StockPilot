# Private beta plan (5–10 testers)

_For the owner. Status: ready to start once the decisions in `docs/INTEGRATION_PLAN.md` are made.
Tester-facing instructions are in `docs/BETA_TESTER_GUIDE.md`._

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
| 1 | Hosting decided (live site or separate beta site) and deploy gate set (`INTEGRATION_PLAN.md`) | Owner | Open |
| 2 | Full e2e suite green on the release branch, both projects | Claude | Done for `d0301f0` (see `QA_RESULTS.md`) |
| 3 | Upgrade test: data from the Oct 28 version opens unchanged | Claude | Done: `scripts/upgrade-check/run.sh` passed (rerun on the final branch) |
| 4 | Dev-dependency advisories patched (SP-004) | Claude | Done: `npm audit` 0 in app and worker |
| 5 | Feedback channel chosen and its address put in the tester guide | Owner | Open |
| 6 | Tester guide reviewed (wording, tone, the feedback address) | Owner | Open |
| 7 | AI scanner stays off in the beta build (`VITE_SCAN_API_URL` unset) | Claude | Done (production default) |
| 8 | Manual pass on a real iPhone (Safari and Home Screen app): `docs/MANUAL_TESTS_IOS.md` | Owner or a tester | Open |

## Feedback channel (owner's choice)

| Option | Pros | Cons |
| --- | --- | --- |
| **A form** (Google Forms, Tally…) with the fields from the tester guide | Easy for testers; structured; private | Screenshots need an upload field |
| **Email** to a dedicated address | Easiest; screenshots attach naturally | Unstructured; you copy reports into issues |
| GitHub issues | Tracks fixes directly | Testers need accounts; **the repo is public**, so reports are public |

Recommendation: a form or email for testers. Claude files confirmed defects in `BUG_TRACKER.md`
(and as GitHub issues if you want) with the tester's details removed.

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

1. Did any figure ever look wrong? Which one?
2. Did you lose anything, or worry that you might?
3. What did you use most? What did you never touch?
4. What's the one thing that would make you use it every week?
5. Would you pay for it? What would it need to have, and how much would feel fair?

## Triage rules

- **Wrong money, data loss, or a crash on a main path:** S1, fix before inviting more testers.
- **A feature that doesn't work as documented:** S2, fix during the beta.
- **Confusing or cosmetic:** S3/S4, collect and batch.
- Ideas go to the ROADMAP with how many testers asked for them.
