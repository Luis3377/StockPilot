# Project status

_Last updated: 2026-12-21 (session 1, continued after the owner's decisions)_

## Where things stand

- **Working branch:** `claude/funny-mccarthy-g5cp6t` (from `fix/tutorial-beta-readiness` @
  `a9bade8`). **PR #16** (https://github.com/Luis3377/StockPilot/pull/16) proposes it into
  `fix/tutorial-beta-readiness`. Open, **not merged**.
- **Version guard:** `claude/version-guard`, one commit on top of the working branch
  (`docs/VERSION_GUARD.md`). Pushed; not merged and no PR yet: both wait for the owner.
- **Default branch** `claude/stockpilot-prototype` @ `281d57b` (Oct 28) is what's live on GitHub
  Pages. Untouched. All later work is in the 15 stacked PRs plus #16.
- **Health (latest):** `npm run check` 455 unit tests on the working branch (461 with the guard) ·
  full browser suite #5 on `07810e8`: 391 passed, 4 failed, all one new bug (SP-015, fixed in
  `e3f8c0e`; the affected specs then passed 60/60) · suite #6 on the guard branch
  (working branch + guard): **399 passed, 0 failed, 0 flaky** · upgrade check and version-guard check passed.
- **Nothing deployed, published or sent.** The beta site, feedback form and production gate are
  prepared and need the owner's accounts (`docs/DEPLOYMENT.md`, "What needs you").

## Phase plan

| # | Phase | Status |
| --- | --- | --- |
| 1–9 | Docs, tutorial verification, audit, fixes, polish, data/perf/privacy, integration plan, beta prep, roadmap | Done (session log below) |
| 10 | Owner decisions of 2026-12-20: #16, deploy gate, beta tools, version guard, beta package | **Done for everything Claude can do**; owner actions open |

## Next step

The beta is ready for the owner's setup. In order (details in `docs/RELEASE_CHECKLIST.md`):

1. **Owner:** "What needs you" items 1–7 in `docs/DEPLOYMENT.md` (production gate; Cloudflare
   account, Pages project, token; GitHub `beta` environment; Access; feedback form).
2. **Owner:** say "go" for the first beta deploy, and whether the version guard ships with the
   beta (recommended: yes, so testers run what production will; it's harmless on a fresh site).
3. **Claude, after that "go":** rerun the full suite and upgrade check on the exact commit; create
   the `beta` branch from it and push; the owner approves the run in Actions.
4. **Owner:** test the beta (checklist part B), then invite testers.

If a session resumes before any owner action: nothing is blocked on Claude. Optional work only:
keep PR #16's description current, rerun suites after any change.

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

Actions only the owner can take (accounts, settings) are listed in `docs/DEPLOYMENT.md` ("What
needs you"). Decisions waiting for the owner, none of them urgent:

1. **"Go" for the first beta deploy**, once the setup is done.
2. **Ship the version guard with the beta?** Recommended: yes (testers then run what production
   will; on a fresh beta site it changes nothing visible). Otherwise it waits for the production
   release.
3. Later: authorization for the top-down merges and the production deploy
   (`docs/INTEGRATION_PLAN.md`, `docs/RELEASE_CHECKLIST.md` part D).

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save (with the
version guard, it can't open them at all).

## Blockers

_None._

## Session log

### Session 1 (after the owner's decisions) — 2026-12-20/21
- CI split into per-device browser jobs (the single job was near its time limit) (`67618f6`).
- PR #16 opened.
- New: "a new version is available" notice and a two-versions-in-two-tabs warning; Copy
  diagnostics (no record contents); backups read back before they count; restores confirmed;
  "Check a backup file"; emergency backup on the crash screen; private beta build with a Beta
  label, feedback link and the AI scanner refused at build time (`13de892`).
- Save-error bar with "Save again" and "Download a backup"; 320 px phone sweep; WCAG 2.2 AA added
  to axe checks; beta note in onboarding; phone load-time script (`07810e8`).
- Full suite #5 found SP-015 (the new backup check rejected form-added items); fixed with a
  regression test (`e3f8c0e`).
- Beta package: deploy workflow, `docs/DEPLOYMENT.md` (hosting, $0 costs, setup, gate),
  feedback form spec + Apps Script (creates the forms closed), tester guide, invitation,
  `docs/RELEASE_CHECKLIST.md` (`4475fe8`).
- Version guard built on `claude/version-guard` with unit, browser and two-release checks, all
  on disposable data (`926da14`).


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
