# Project status

_Last updated: 2026-12-25 (release candidate 2 ready on `claude/beta-rc-2`; beta still runs `d91e75b`)_

## Where things stand

- **Release candidate 2 is ready** on `claude/beta-rc-2` (pushed; app code final at `0c1de32`,
  later commits change only a test helper and Markdown). It is `claude/beta-rc-1` @ `4c938a7` plus
  the fixes for everything the first beta's QA found (SP-018 to SP-027, and its smaller
  observations as SP-032) and what turned up looking for the same causes (SP-028 to SP-031, and
  SP-033 from GitHub CI): `BUG_TRACKER.md`. Health on the final code: unit **734/734** (and in
  Chicago, Los Angeles and Tokyo), worker 88/88, browser suite **463 passed, 0 failed, 0 flaky**,
  upgrade check passed, version guard 14/14, beta build OK, paid-AI refusal 10/10, GitHub CI 4/4
  (`QA_RESULTS.md`). Database version 2, the backup format and stored records are
  unchanged. **Not deployed**: the live beta still has SP-018 (S1), SP-019 (S2) and SP-028 (S2).
- **The first beta's QA** (Cowork, 2026-12-25, signed in): private (nine addresses showed the
  sign-in), build `d91e75b-my2j3v2t`, Beta label, no AI, sale and lot arithmetic exact; one check
  failed (3.8, narrow phones: SP-024) and ten defects were reported. All fixed in RC2.
- **The private beta is live** at `https://stockpilot-beta.pages.dev`, behind Cloudflare Access,
  running build **`d91e75b-my2j3v2t`** (commit `d91e75b71e827c4a3cc88fdb811866c1baa4f486`,
  approved by the owner 2026-12-25). Run 51729293899: build passed; the owner approved; the
  pre-upload check confirmed `stockpilot-beta.pages.dev` / `main`; 51 files uploaded.
  Signed out, every address (main, files, the new deployment `6a34bb94.…`, made-up addresses)
  answers `302` to the sign-in. The deployed files were checked: Beta, no AI, no feedback link yet
  (`QA_RESULTS.md`, 2026-12-25). Not yet checked: the live site **after signing in** (owner +
  Cowork, `docs/beta/COWORK_POSTDEPLOY_TEST_HANDOFF.md`). No testers invited.
- **Infrastructure: done 2026-12-24** by Claude Cowork and the owner
  (`docs/beta/COWORK_INFRA_HANDOFF.md`, findings folded into `docs/DEPLOYMENT.md`): production gate
  on `github-pages`; Zero Trust Free (team `stockpilot-beta`, One-time PIN); Pages project
  `stockpilot-beta` (production branch `main`) holding only the placeholder; Access on the main
  and every preview address (two applications, one shared policy with only the owner's email),
  verified signed out; Pages-only API token (expires **2027-03-24**); GitHub `beta` environment
  with reviewer, `beta`-only branch rule and both secrets. Rechecked by Claude 2026-12-25: signed
  out, the main address, `/version.json` and a made-up preview address all `302` to the sign-in.
- **The deployed commit** `d91e75b` contains: the working branch `claude/funny-mccarthy-g5cp6t`
  @ `9140858` (= PR #16, open, not merged); `claude/beta-rc-prep` (doc corrections, Cowork
  handoff, placeholder, SP-016 fix, SP-017 test fix); the version guard (`926da14`, merged in
  `dbbd69c`; the `claude/version-guard` branch on GitHub is still `07a44ec`). Its app code is
  identical to `6d1e91b`.
- **Branches on GitHub:** `beta` = `d91e75b` (what's deployed; a push to it deploys only after
  approval). `claude/beta-rc-1` @ `4c938a7` (`d91e75b` + two docs-only commits, pushed with the
  owner's OK). `claude/beta-rc-2` = RC2 (newest line; continue from it).
- **Default branch** `claude/stockpilot-prototype` @ `281d57b` (Oct 28) is what's live on GitHub
  Pages. Untouched (one deployment, Oct 28).
- **Health on `d91e75b`:** unit 467/467, worker 88/88, browser suite **399 passed, 0 failed,
  0 flaky**, upgrade check passed, version-guard check 14/14, beta build OK, paid-AI refusal 10/10,
  GitHub CI 4/4. No open S1/S2.
- Not done, by the owner's limits: no merges, no production change, no paid AI, scanner Worker
  untouched, no testers invited, no forms published, no expenses.

## Phase plan

| # | Phase | Status |
| --- | --- | --- |
| 1–9 | Docs, tutorial verification, audit, fixes, polish, data/perf/privacy, integration plan, beta prep, roadmap | Done (session log below) |
| 10 | Owner decisions of 2026-12-20: #16, deploy gate, beta tools, version guard, beta package | Done for everything Claude can do |
| 11 | Owner decisions of 2026-12-24: Cloudflare beta with the version guard, AI off, $0, production and scanner Worker untouched | Release candidate done; infrastructure done (Cowork + owner) |
| 12 | First beta deploy (owner's "go", 2026-12-25) | **Live** behind the sign-in; tested by Cowork (SP-018 to SP-027 found) |
| 13 | Release candidate 2 (owner's brief, 2026-12-25): the QA's defects and polish, same root causes elsewhere, expanded tests | **Ready** on `claude/beta-rc-2`; deploy waits for the owner's "go" |

## Next step

1. **Owner:** review RC2 (the pull request for `claude/beta-rc-2`, and `BUG_TRACKER.md` SP-018 to
   SP-033), answer the decisions below, then give the **"go" for the named RC2 commit** (the
   branch's tip once the pull request's checks are green).
2. **Owner + Cowork, before the deploy:** Part 0 of `docs/beta/COWORK_RC2_RETEST_HANDOFF.md` (note
   the first beta's figures).
3. **Claude, after the "go":** rerun the checks on that commit, move `beta` to it; the owner
   approves the run.
4. **Owner + Cowork:** the rest of the RC2 retest (old records unchanged, each defect, narrow
   screens, production unchanged).
5. **Owner:** checklist part B (own use, iPhone, feedback form linked), then the "go" to invite.

For later deploys: if a run stops at "Check the beta project", a secret value is probably wrong (or the token expired, 2027-03-24); the owner
re-enters it in the `beta` environment and re-runs the job. Never print the values.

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

1. **"Go" for deploying RC2** to the beta: name the commit (the tip of `claude/beta-rc-2`).
2. **Link the feedback form before inviting testers.** Without it, RC2's welcome note tells testers
   to reply to their invitation (and Settings can copy diagnostics). Inviting before the form exists
   is possible but feedback then arrives by email.
3. **Decimal commas:** RC2 refuses `12,50` with a clear message instead of guessing. Accepting
   European formats for EUR/GBP users would be a later product change (ROADMAP 1.14).
4. **Future dates:** RC2 refuses dates after today for sales, purchases, bulk lots, logged time and
   trips (planning and Max Bid keep future dates). Should a trip or time entry ever be logged ahead?
5. **Defaults RC2 chose (confirm or change):** Year-End Review opens on the latest past year that
   has sales and no review, else this year; switching to Small business sets the low-stock default
   of 5 only when none is set; a collector without sales sees no "Sitting the longest" section;
   Settings → About says "Early version".
6. **Turn on two-factor sign-in for Cloudflare** (Cowork saw it off on 2026-12-24). Recommended.
7. **Renew the Cloudflare token before 2027-03-24** (`docs/DEPLOYMENT.md`, section 3 step 4).
8. **The existing scanner Worker** is live and enabled with its AI key (left untouched by your
   decision). The beta never calls it. Do you want it switched off (`SCANNER_ENABLED=false`) for
   the beta period? Only you can change it; it's not needed for the beta.
9. Later: authorization for the top-down merges and the production deploy
   (`docs/INTEGRATION_PLAN.md`, `docs/RELEASE_CHECKLIST.md` part D).

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save (with the
version guard, it can't open them at all).

## Blockers

_None._

## Session log

### Session 1 (release candidate 2) — 2026-12-25
- The owner's brief: fix everything the first beta's QA found, prioritizing money, data integrity
  and dates; the polish list; tests written to fail first; look for the same causes elsewhere;
  prepare RC2 and a Cowork retest. No deploys, merges, Cloudflare changes, paid AI or testers.
- Phase 1: SP-018 (money), SP-019/020 (local dates), SP-021 (future dates), SP-022 (manifest),
  SP-023 (discard question), SP-024 (narrow phones), SP-025, SP-026, SP-027, and notifications
  moved off dialog buttons. Phase 2: the twelve smaller observations (SP-032).
- Phase 4 finds: SP-028 (typed quantities and counts changed silently), SP-029 (two phone pages
  scrolled sideways, hidden by a blind width check), SP-030 (lesson box lag and two load-sensitive
  tests, already failing on RC1), SP-031 (collector Insights wording).
- Full regression on `df3f863`: everything passed (`QA_RESULTS.md`). Docs, `docs/beta/COWORK_RC2_RETEST_HANDOFF.md`.
- GitHub CI was red on mobile from `106bd7e` while every local run passed: its font (DejaVu Sans)
  is wider. Reproduced with `scripts/ci-fonts/fonts.conf`; looking further found labels running out
  of their buttons with any font (SP-033, fixed in `0c1de32`). One guided-tour flake on CI traced
  to the `settledBox` helper (SP-030 follow-up, `ea8ba8e`). Every check rerun on the final code:
  all passed; GitHub CI 4/4. PR opened.
- Known limitations kept: unit-test fixtures use noon UTC, so the whole suite is valid from UTC−11
  to UTC+11 (the dedicated time-zone tests cover +13 and +14); the Sales page shows the inventory
  losses card only once a sale exists (no period picker there before that).

### Session 1 (first beta deploy) — 2026-12-25
- Cowork finished the infrastructure on 2026-12-24 (its report is in `QA_RESULTS.md`). The owner
  gave the "go" for `d91e75b`.
- Reran every check on that exact commit: all passed (399/0/0 browser suite). Confirmed the
  Cloudflare API field names behind the workflow's pre-upload check, the signed-out redirects, and
  that no `beta` branch existed. Pushed `beta` at `d91e75b`; the build job passed and the deploy
  waits on the `beta` environment (reviewer Luis3377; confirmed read-only from the run's pending
  deployment).
- Folded Cowork's findings into the docs (Restrict previews; production branch shown; one shared
  Access policy; team and sign-in page names; charges above free limits; token expiry) and wrote
  `docs/beta/COWORK_POSTDEPLOY_TEST_HANDOFF.md`. Docs commit kept local until the owner OKs a push.
- The owner approved the run; it deployed `d91e75b` (51 files; pre-upload check passed). Signed-out
  checks on every address passed; the deployed artifact was downloaded and its exact files driven
  in a browser (desktop + iPhone): Beta, build `d91e75b`, no AI, no errors.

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
  branch, so the deploy workflow now checks it before uploading (`3119ff3`). Candidate `8c3925b`.
- On the owner's OK, pushed `claude/beta-rc-prep` and `claude/beta-rc-1` (CI only). The tag push
  was refused by the session's Git proxy (policy); not worked around.
- CI: `8c3925b` green; `claude/beta-rc-prep` failed the demo-mode accessibility sweep on iPhone 13
  (SP-017): the test checked the dark Overview while its buttons were still fading after the theme
  switch. Reproduced, fixed in the test (`f807c2c`), 20/20 stress runs, merged into the candidate.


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
