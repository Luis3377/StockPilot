# Project status

_Last updated: 2026-12-24 (beta release candidate prepared, after the Dec 24 infrastructure handoff)_

## Where things stand

- **Beta release candidate:** branch **`claude/beta-rc-1`**, local only (not pushed), tip tagged
  **`beta-rc-1`** (local tag). Tested commit **`6d1e91b`**; `3119ff3` adds the deploy workflow's
  pre-upload check (app code identical); the tip only records the results
  (`docs/beta/RC1_READINESS_REPORT.md`). It contains:
  - the working branch `claude/funny-mccarthy-g5cp6t` @ `9140858` (= PR #16, open, not merged);
  - `claude/beta-rc-prep` (local): the seven doc corrections from the Dec 24 handoff, the Cowork
    setup handoff and placeholder page, and the SP-016 fix (every beta build refuses paid AI);
  - `claude/version-guard` (`926da14`, pushed earlier), now merged with the above locally.
- **Default branch** `claude/stockpilot-prototype` @ `281d57b` (Oct 28) is what's live on GitHub
  Pages. Untouched. There is no `beta` branch.
- **Health on the candidate** (`QA_RESULTS.md`, 2026-12-24): unit 467/467, worker 88/88, full
  browser suite **399 passed, 0 failed, 0 flaky**, upgrade check passed, version-guard check
  14/14, beta build OK and paid-AI refusal 10/10.
- **Nothing pushed, merged, deployed, published or sent** in this block. No account settings
  changed, no credentials created.

## Phase plan

| # | Phase | Status |
| --- | --- | --- |
| 1–9 | Docs, tutorial verification, audit, fixes, polish, data/perf/privacy, integration plan, beta prep, roadmap | Done (session log below) |
| 10 | Owner decisions of 2026-12-20: #16, deploy gate, beta tools, version guard, beta package | Done for everything Claude can do |
| 11 | Owner decisions of 2026-12-24: Cloudflare beta with the version guard, AI off, $0, production and scanner Worker untouched | **Release candidate ready**; infrastructure setup next (Cowork + owner) |

## Next step

1. **Owner + Cowork:** the infrastructure setup in `docs/beta/COWORK_INFRA_HANDOFF.md`, in its
   order: production gate → Zero Trust Free (owner's payment details) + one-time PIN → Pages
   project with the placeholder → Access on the main and preview addresses, checked in a private
   window → API token (owner) → GitHub `beta` environment with reviewer and secrets (owner pastes).
   Cowork's report comes back to a Claude Code session.
2. **Owner:** authorize pushing `claude/beta-rc-prep` and `claude/beta-rc-1` (needed before the
   `beta` branch can be created from the candidate), and say **"go"** for the first deploy.
3. **Claude, after "go":** rerun the checks on the approved commit, have the `beta` environment
   confirmed in the browser, create and push `beta`; the owner approves the run in Actions;
   private-window checks again (`docs/RELEASE_CHECKLIST.md` A14–A15).
4. **Owner:** test the beta (checklist part B), then invite testers.

If a session resumes before any owner action: work from `claude/beta-rc-1`. Nothing is blocked on
Claude.

## Owner decisions (2026-12-24)

1. A separate, access-restricted **Cloudflare Pages** beta website.
2. **Include the version guard in the beta candidate.**
3. Keep all paid AI functionality disabled.
4. Keep production and the existing scanner Worker untouched.
5. A **$0** operating budget for this initial beta.

Authorized: the remaining local development and pre-deployment preparation. Not authorized:
pushing, merging, deploying, publishing, changing account settings, creating credentials,
spending money, contacting testers.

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

Actions only the owner can take (sign-in, payment details, credentials, approvals) are tagged in
`docs/beta/COWORK_INFRA_HANDOFF.md`. Decisions waiting for the owner:

1. **Authorize pushing** `claude/beta-rc-prep` and `claude/beta-rc-1` (and, if wanted, a PR for
   them on top of #16). Until then they exist only in this cloud session's container: if it's
   reclaimed, the work is lost, so this is the most time-sensitive item.
2. **"Go" for the first beta deploy**, after the infrastructure setup passes its checks.
3. **The existing scanner Worker** is live and enabled with its AI key (left untouched by your
   decision). The beta never calls it. Do you want it switched off (`SCANNER_ENABLED=false`) for
   the beta period? Only you can change it; it's not needed for the beta.
4. Later: authorization for the top-down merges and the production deploy
   (`docs/INTEGRATION_PLAN.md`, `docs/RELEASE_CHECKLIST.md` part D).

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save (with the
version guard, it can't open them at all).

## Blockers

_None._

## Session log

### Session 1 (Dec 24 handoff) — 2026-12-24
- Started from Cowork's read-only infrastructure handoff; rechecked only the Git facts it states
  (all matched: production `281d57b` → #15 `a9bade8` → working branch `9140858`; the guard lacked
  only `9140858`; no `beta` branch).
- SP-016 found and fixed: a beta-mode build with `VITE_CHANNEL` overridden could turn on paid AI.
  New guard module, unit tests and `scripts/beta-ai-guard-check/run.sh` (also in CI) (`b0a5b31`).
- The seven doc corrections, verified against Cloudflare's current docs (and the one-time PIN no
  longer being added automatically); Cowork infrastructure handoff and placeholder page (`6b8905c`).
- Version guard merged with the above; release candidate `claude/beta-rc-1` @ `6d1e91b`, fully
  tested (399/0/0 browser suite). Found that Direct Upload projects don't show their production
  branch, so the deploy workflow now checks it before uploading (`3119ff3`). All local; nothing
  pushed.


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
