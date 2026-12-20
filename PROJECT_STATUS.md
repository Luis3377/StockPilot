# Project status

_Last updated: 2026-12-20 (session 1)_

## Where things stand

- **Working branch:** `claude/funny-mccarthy-g5cp6t`, branched from `fix/tutorial-beta-readiness`
  @ `a9bade8` (verified identical to `origin/fix/tutorial-beta-readiness`).
- **Default branch** `claude/stockpilot-prototype` @ `281d57b` (Oct 28) is what's live on GitHub
  Pages. It is 79 commits behind the baseline. All later work is in 15 open, stacked PRs.
- **Baseline health (a9bade8, this session):** typecheck clean · unit 438/438 · build OK ·
  worker 88/88 · e2e: see `QA_RESULTS.md`.

## Phase plan

| # | Phase | Status |
| --- | --- | --- |
| 1 | Persistent docs (`CLAUDE.md` + tracking docs) | In progress |
| 2 | Browser verification of PR #15 tutorial fixes (17 lessons, finance, mobile, practice isolation) | Not started |
| 3 | Audit of every feature in all three modes | Not started |
| 4 | Fix confirmed defects, regression tests, flaky-test investigation | Not started |
| 5 | UI/UX polish (usability, consistency, accessibility, first-run) | Not started |
| 6 | Data integrity, backup/recovery, financial accuracy, performance, privacy, readiness | Not started |
| 7 | Integration strategy for the 15 PRs + Pages auto-deploy | Not started |
| 8 | Private beta preparation (5–10 testers) | Not started |
| 9 | Prioritized roadmap to commercial release | Not started |

## Next step

Finish Phase 1 (commit + push the docs), then start Phase 2 with the e2e baseline results.

## Decisions needed from the owner

_None yet._

## Blockers

_None._

## Session log

### Session 1 — 2026-12-20
- Verified repo access, fetched all branches, confirmed baseline `a9bade8`.
- Created working branch, installed dependencies, ran baseline checks.
- Found from CI history: two intermittent mobile tutorial tests (see `BUG_TRACKER.md`).
- Found: dev-dependency advisories (Vite, wrangler), bundle size 1.3 MB (369 kB gzip) vs.
  README's "~155 kB".
