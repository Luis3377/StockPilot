# Project status

_Last updated: 2026-12-20 (session 1, continued)_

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
| 1 | Persistent docs (`CLAUDE.md` + tracking docs) | Done (`3281458`) |
| 2 | Browser verification of PR #15 tutorial fixes (17 lessons, finance, mobile, practice isolation) | Done: 2 defects fixed (SP-006, SP-007) |
| 3 | Audit of every feature in all three modes | Done: sweep of every screen; SP-003, SP-010, SP-014 fixed |
| 4 | Fix confirmed defects, regression tests, flaky-test investigation | In progress: SP-008, SP-013 fixed; SP-001/002 stress run next |
| 5 | UI/UX polish (usability, consistency, accessibility, first-run) | Started: SP-011 fixed; SP-009 (demo data) open |
| 6 | Data integrity, backup/recovery, financial accuracy, performance, privacy, readiness | Not started |
| 7 | Integration strategy for the 15 PRs + Pages auto-deploy | Not started |
| 8 | Private beta preparation (5–10 testers) | Not started |
| 9 | Prioritized roadmap to commercial release | Not started |

## Next step

1. Confirm the full e2e run on `d0301f0` (log in `QA_RESULTS.md`), then push.
2. Phase 4: stress-run the two historical flaky tests on mobile (SP-001, SP-002):
   `CI=1 npx playwright test e2e/beta-readiness.spec.ts:279 e2e/tutorial.spec.ts:42 --project=mobile --repeat-each=25 --retries=0 --trace off`.
   Both had targeted fixes (`ee62b94`, `a9bade8`) after the CI failures. Close them if they pass.
3. Phase 5: richer demo data (SP-009), first-run review.
4. Phase 6: patch dev dependencies (SP-004), code splitting (SP-005), backup/restore and
   data-integrity review.

## Decisions needed from the owner

Nothing is blocked on these yet; they're needed before anything goes live. Details and
recommendations are in `docs/INTEGRATION_PLAN.md` and `docs/BETA_PLAN.md`.

1. **Gate production deploys**: add yourself as a required reviewer on the `github-pages`
   environment (Settings → Environments). Recommended: merging and going live become separate steps.
2. **Beta hosting**: testers on the live site, or on a separate beta site (production stays on the
   Oct 28 version until the beta ends)?
3. **Go-ahead to land the PR stack top-down** (#16 → #15 → … → #2; deploys nothing), then **when**
   to merge #1 and approve the one deploy.
4. **Feedback channel** for testers (a form or an email address) for `docs/BETA_TESTER_GUIDE.md`.

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save.

## Blockers

_None._

## Session log

### Session 1 (continued) — 2026-12-20
- Phase 2: new `e2e/verify-lessons.spec.ts` walks all 17 lessons in every mode with independent
  expected figures and practice-isolation checks. 18/18 pass after fixing SP-006 and SP-007.
- Phase 3: new `e2e/audit-sweep.spec.ts` + `e2e/fixtures/sampleBusiness.ts` (realistic data built
  with domain actions) sweep every screen in every mode, empty, missing records and dark mode.
  Fixed SP-003, SP-010 and SP-014. Hand-checked the figures on the main money screens.
- Full e2e on the Phase 2/3 changes: 351 passed, 1 flaky → root-caused as SP-013 (forms reset
  after paint) and fixed. Added error boundaries (SP-008) and the phone photo placeholder (SP-011).
- Commits: `0ae8327`, `2e72368`, `008f0ad`, `d0301f0`.

### Session 1 — 2026-12-20
- Verified repo access, fetched all branches, confirmed baseline `a9bade8`.
- Created working branch, installed dependencies, ran baseline checks.
- Found from CI history: two intermittent mobile tutorial tests (see `BUG_TRACKER.md`).
- Found: dev-dependency advisories (Vite, wrangler), bundle size 1.3 MB (369 kB gzip) vs.
  README's "~155 kB".
