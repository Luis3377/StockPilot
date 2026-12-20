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
| 6 | Data integrity, backup/recovery, financial accuracy, performance, privacy, readiness | Done for beta: upgrade check passed, SP-004 and SP-005 fixed; privacy checked (no network calls with the AI off) |
| 7 | Integration strategy for the 15 PRs + Pages auto-deploy | Done: `docs/INTEGRATION_PLAN.md` (needs owner decisions) |
| 8 | Private beta preparation (5–10 testers) | Done: `docs/BETA_PLAN.md`, `docs/BETA_TESTER_GUIDE.md` (needs owner decisions) |
| 9 | Prioritized roadmap to commercial release | Done: `ROADMAP.md` |

## Next step

All nine phases have a first complete pass. What's left needs the owner, or is optional polish:

1. **Owner decisions** below (deploy gate, beta hosting, go-ahead for the top-down merges, feedback
   channel). Nothing is merged or deployed without them.
2. Both were green on the branch's latest commit (full suite #4: 374 passed, 0 flaky; upgrade check
   passed). If anything changes before the go-ahead, rerun `scripts/upgrade-check/run.sh` and the
   full e2e suite, then open PR #16 (`claude/funny-mccarthy-g5cp6t` → `fix/tutorial-beta-readiness`) as in
   `docs/INTEGRATION_PLAN.md` step 2 (only once the owner says go).
3. Optional, from `ROADMAP.md` stage 2: "Copy diagnostics" in Settings, a "new version available"
   notice, more code splitting (assistant panel, charts).

## Owner decisions (2026-12-20)

1. **Beta hosting:** a separate, access-restricted beta site on its own hostname (so its browser
   storage is separate). Production stays unchanged.
2. **Deploy gate:** approved. Claude prepares it; the owner applies the settings that need their
   own GitHub/Cloudflare login (see `docs/DEPLOYMENT.md`).
3. **PRs:** Claude may open PR #16 and prepare integration. **No merging of existing PRs and no
   deploys** until the owner explicitly authorizes them.
4. **Feedback:** a structured, private feedback form. Prepare questions, process and tester
   instructions; **don't publish it yet**.
5. **Version guard:** wanted before production. Develop and test it on an isolated branch with
   disposable test data only; no irreversible database change in any existing user environment.
6. **Improvements:** go ahead with copy diagnostics, new-version notice, justified performance
   work, error recovery, backup/restore verification, mobile/accessibility, first-run polish.
7. **Beta:** 5–10 testers, paid AI off. Prepare hosting recommendation, costs, deploy steps,
   tester onboarding and a release readiness checklist.

Standing rule: no expenses, nothing published, no tester contact, no production change without
the owner's explicit approval.

## Decisions needed from the owner

_None open._ Actions only the owner can take are listed in `docs/DEPLOYMENT.md` ("What needs
you").

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save.

## Blockers

_None._

## Session log

### Session 1 (later) — 2026-12-20
- Phase 5: the demo now shows the signature features: a lot, a Max Bid plan, sourcing, a trip,
  time, a tax reserve (SP-009, `b3bc974`).
- Phases 6–9: `docs/INTEGRATION_PLAN.md`, `docs/BETA_PLAN.md`, `docs/BETA_TESTER_GUIDE.md`,
  `ROADMAP.md` rewritten, and `scripts/upgrade-check/` (live data opens unchanged here: passed)
  (`e1863e8`).
- Phase 4: SP-002 (guided tour flaky on phones) root-caused and fixed, 80/80 stress runs
  (`f09e5a8`). Full suite #3: 372 passed, 0 flaky.
- Phase 6: dev-dependency advisories patched (SP-004; `npm audit` 0) and screens split into
  their own files (SP-005; first load 1.3 MB → 868 kB, 369 → 262 kB gzip), with a "couldn't be
  loaded" screen. Vite 8.4's new process lock needed `--bypass-lock` on the test servers.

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
