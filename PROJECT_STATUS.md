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
| 1 | Persistent docs (`CLAUDE.md` + tracking docs) | Done |
| 2 | Browser verification of PR #15 tutorial fixes (17 lessons, finance, mobile, practice isolation) | Done: SP-006, SP-007 fixed |
| 3 | Audit of every feature in all three modes | Done: SP-003, SP-010, SP-014 fixed |
| 4 | Fix confirmed defects, regression tests, flaky-test investigation | Done: SP-008, SP-013 fixed; SP-001 verified; SP-002 root-caused and fixed |
| 5 | UI/UX polish (usability, consistency, accessibility, first-run) | Done for beta: SP-009 (demo), SP-011; SP-012 by design |
| 6 | Data integrity, backup/recovery, financial accuracy, performance, privacy, readiness | Partly: upgrade check passed; SP-004 (dev deps) and SP-005 (bundle size) open |
| 7 | Integration strategy for the 15 PRs + Pages auto-deploy | Done: `docs/INTEGRATION_PLAN.md` (needs owner decisions) |
| 8 | Private beta preparation (5–10 testers) | Done: `docs/BETA_PLAN.md`, `docs/BETA_TESTER_GUIDE.md` (needs owner decisions) |
| 9 | Prioritized roadmap to commercial release | Done: `ROADMAP.md` |

## Next step

1. **SP-004:** patch dev dependencies (`vite` 8.3.5 → 8.4.4 in the app and `worker/`, `wrangler`
   → 4.176.0), then `npm run check`, `npm run test:worker`, full e2e.
2. **SP-005:** route-level code splitting (`React.lazy` per route in `src/App.tsx`, with a small
   loading state), measure the first-load size, correct the README's "~155 kB". Full e2e after:
   lessons wait for their targets, so lazy screens should be fine, but check.
3. Rerun `scripts/upgrade-check/run.sh` and the full suite on the final branch before the owner's
   go-ahead (`docs/INTEGRATION_PLAN.md`).
4. Then wait for the owner's decisions below. Nothing is merged or deployed without them.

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
