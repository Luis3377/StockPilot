# StockPilot — instructions for Claude sessions

StockPilot is an inventory and profit assistant for resellers, collectors and small businesses.
It is a local-first React + TypeScript web app: all data lives in the browser's IndexedDB, with
no accounts, servers or paid services. There is an optional, off-by-default AI backend
(Cloudflare Worker in `worker/`).

**To resume work: read `PROJECT_STATUS.md` first.** It says what phase we're in, what was
done last, and the exact next step. Then check `BUG_TRACKER.md` for open defects.

## Tracking documents (keep them current)

| File | Purpose | Update when |
| --- | --- | --- |
| `PROJECT_STATUS.md` | Current phase, last completed work, **next step**, blockers, decisions awaiting the owner | End of every work block, and before a session ends |
| `BUG_TRACKER.md` | Every confirmed defect: ID, severity, repro, root cause, fix commit, regression test | A defect is found, fixed or retested |
| `QA_RESULTS.md` | Test runs and audit results (what was tested, how, pass/fail, evidence) | After each test run or audit pass |
| `CHANGELOG.md` | User-visible changes per version/branch, Keep a Changelog style | Every commit that changes behaviour |
| `ROADMAP.md` | Prioritized path to private beta and commercial release | Priorities change |
| `docs/*.md` | Feature specs (formulas, rules, limitations). One per feature | The feature changes |

## Owner's boundaries (do not cross without explicit approval)

- **Never merge into, or push to, the default branch `claude/stockpilot-prototype`.** Every push
  to it auto-deploys to GitHub Pages (`.github/workflows/deploy-pages.yml`), i.e. to live users.
- Don't deploy anything, spend money, turn on paid AI services, or set Worker secrets.
- Don't delete existing user data, and never add automatic data migration or overwriting.
- Don't make major architectural changes (e.g. adding a backend, accounts, sync) or financial
  policy changes (formulas, tax wording, what counts as profit) without approval.
- Preserve existing functionality and the product vision (below).
- Allowed without asking: change code, create/push development branches, commit, open PRs, run
  tests, fix routine technical problems.
- Only interrupt the owner for genuine product decisions, permissions or unavoidable blockers.
  Log those under "Decisions needed" in `PROJECT_STATUS.md`.

## Branches

Release and beta: `docs/DEPLOYMENT.md` (what needs the owner), `docs/RELEASE_CHECKLIST.md`,
`docs/INTEGRATION_PLAN.md`. The beta deploys only from a branch named `beta`, after the owner's
approval; never create or push `beta` without the owner's explicit "go".

- **Baseline:** `fix/tutorial-beta-readiness` @ `a9bade8` (the newest of 16 stacked branches).
- **Working branch for this effort:** `claude/funny-mccarthy-g5cp6t` (branched from `a9bade8`).
  A cloud session may be told to use a different `claude/…` branch; branch it from the latest
  working branch, not from the default branch.
- **Version guard:** `claude/version-guard` (database version 2, `docs/VERSION_GUARD.md`).
  Irreversible per browser. The owner decided (2026-12-24) that it ships in the beta.
- **Beta release candidate 1 (deployed line):** `claude/beta-rc-1` = working branch +
  `claude/beta-rc-prep` (doc corrections, SP-016) + `claude/version-guard`.
  Both were pushed on 2026-12-24 with the owner's OK. The owner approved `d91e75b` for the first
  beta deploy (2026-12-25). Every beta deploy needs the owner's "go" for a named commit, then
  their approval of the run.
- **Beta release candidate 2:** `claude/beta-rc-2` = `claude/beta-rc-1` @ `4c938a7` + the fixes
  from the first beta's QA (SP-018 to SP-033). Deployed 2026-12-25 as `f5261ab` (build
  `f5261ab-my3espgm`), replaced by RC3. Move `beta` only by fast-forward, never force.
- **What's live in the beta: Ask StockPilot,** `beta` = `e1e3dba` (build `e1e3dba-my5fa7h0`,
  run 52064283039, approved by the owner 2026-12-27). `codex/ask-stockpilot` (ChatGPT) = `f2c84b9`
  (voice follow-ups, PR #22) + the beta-only Ask tab and SP-055 to SP-058. **Start new work from
  `e1e3dba`.** ChatGPT's owner-only live voice prototype is on `codex/owner-live-voice` (PR #23, not
  deployed in the beta, paid AI off): stay out of `src/pages/voice`, `src/pages/ask`, `src/domain/voice*`,
  `src/domain/conversation.ts` and `src/ownerVoice` while ChatGPT works there. Retest guides:
  `docs/beta/ASK_RETEST.md`, `docs/beta/VOICE_RETEST.md`, `docs/beta/COWORK_RC4_RETEST_HANDOFF.md`.
- **Beta release candidate 4:** `claude/beta-rc-4` = `claude/beta-rc-3` + the damaged-backup
  message, SP-041, a clean-browser restore test and the feedback link inserted at deploy time from
  the secret `BETA_FEEDBACK_URL` (never put the link in the repository: it's public). Live as part
  of `dc5925d`.
- **Beta release candidate 3:** `claude/beta-rc-3` = `claude/beta-rc-2`
  @ `52a9558` + the fixes from Cowork's RC2 retest (SP-034 to SP-040). The owner
  approved `020e760` (2026-12-26; build `020e760-my4qxexo`, run 51988986908), replaced the same day.
  The retest is `docs/beta/COWORK_RC3_RETEST_HANDOFF.md`. Every beta deploy needs the owner's "go"
  for a named commit, then their approval of the run.
- **Owner AI test (not deployed, paid AI off):** `claude/ai-owner-test` = RC3 + the AI audit, the
  owner-only AI build (`npm run build:ai-owner`) and a separate Worker config
  (`worker/wrangler.owner-test.toml`, Worker `stockpilot-ai-owner-test`, ships with AI switched off).
  See `docs/AI_OWNER_TEST.md` on that branch. Deploying it, an API key and turning AI on all need
  the owner.
- **Never run `npm run deploy:preview` in `worker/`:** it overwrites the live scanner Worker.
- The 15 open PRs (#1–#15) are a **linear stack**: each PR's base is the previous PR's branch,
  and #1's base is the default branch. See `docs/INTEGRATION_PLAN.md` for how they'll be merged.
- Never start work from the default branch: it's 77+ commits behind.

## Commands

```bash
npm ci                    # install (also: cd worker && npm ci, for worker tests)
npm run dev               # http://localhost:5173
npm run check             # typecheck + unit tests + build
npm test                  # unit tests (Vitest, ~5 s, 730+ tests)
npm run test:tz           # the unit suite in Chicago, Los Angeles and Tokyo (also in CI)
npm run test:worker       # AI backend unit tests
CI=1 npx playwright test --trace off            # full browser suite, desktop + iPhone 13 (~12 min, 4 CPUs)
npx playwright test e2e/tutorial.spec.ts --project=mobile --trace off   # one file/project
scripts/upgrade-check/run.sh   # data saved by the live version must open unchanged here (~1 min)
npm run build:beta        # private beta build (Beta label, feedback link; refuses the AI scanner)
scripts/version-guard-check/run.sh   # old release vs this build, two tabs (version guard)
scripts/beta-ai-guard-check/run.sh   # every beta build refuses paid AI (10 real builds, ~1 min)
```

- Playwright 1.63 and Chromium are preinstalled in cloud sessions (`/opt/pw-browsers`). Don't run
  `playwright install`. Pass `--trace off` unless you're debugging a failure.
- The e2e suite builds and serves three apps: the standard build on port 4174, a build with
  the AI scanner enabled (mocked API at `http://scan.test`) on 4175, and the beta build (with a
  placeholder feedback form address) on 4176. `CI=1` gives 1 retry and
  forbids `.only`. Without `CI`, an already-running server on those ports is reused, so a stale
  `vite preview` can serve old code: kill it or set `CI=1`. Vite 8.4+ refuses a second
  `vite preview` of this project ("Found another Vite preview process"), so the test servers and
  the upgrade check pass `--bypass-lock`; add it to any new preview command too.
- No test calls a real AI service. Never add one that does.

## Architecture

```
src/domain/    Pure TypeScript: types, money (cents), dates, pure state transitions (actions.ts),
               lots, bids, reconcile, ledger, close, yearEnd, planning, sourcing. No browser APIs.
src/data/      store.ts (app state + commit), storage.ts (IndexedDB adapter), sanitize.ts
               (validates everything loaded or restored), backup.ts, demo.ts
src/insights/  Calculations behind dashboards and the assistant (every answer is reproducible
               from records), rule-based alerts, monthly close, year-end, planning, sourcing
src/learn/     Learning Center: lessons.ts (17 lessons as data), TourRunner.tsx (engine),
               TourProvider.tsx, progress.ts, session.ts (tab ownership), help.ts (? help topics)
src/csv/       CSV parse/write, inventory import, exports
src/marketplace/ eBay transaction/payout report parsing (+ sanitized fixtures)
src/ai/        Scanner + "explain with AI" client and strict response validators
src/pages/     Screens and dialogs (DialogHub opens dialogs app-wide)
src/ui/        Design-system components (Button, Dialog, Fields, charts, Toast, Confirm…)
e2e/           Playwright specs; helpers.ts (onboard, nav, addItem…), tourHelpers.ts (lessons)
worker/        Cloudflare Worker for the AI scanner (invite codes, limits, budget)
```

- **State:** one `AppStore` (`src/data/store.ts`). Every change goes through `commit(action)`,
  which runs a pure domain action, enforces closed-month/finalized-year locks, updates the UI
  and persists in order. Other tabs are told to reload via `BroadcastChannel`.
- **Datasets:** `real`, `demo` and `practice` are separate. `datasetFor(settings)` picks one.
  Practice (Learning Center lessons) must never touch real or demo data. Data management
  (backup/restore/import/demo/reset/erase) is refused while practicing (`PracticeLockError`).
- **Routing:** `HashRouter` (works from any static sub-path). Routes are in `src/App.tsx`.
- **Modes:** `reseller`, `collector`, `business` (`src/lib/modes.ts`). Mode changes the dashboard
  and lesson path, never the data. Collectors opt in to sales tracking (`salesEnabled`).

## Product rules (don't break these)

- **Money is cent-exact.** Values are stored in currency units as typed; every result goes
  through `src/domain/money.ts` (`toCents`, `sumMoney`, `multiplyMoney`, `exactPerUnit`).
  Splits use largest-remainder so parts always sum to the total.
- **Realized and projected figures are never merged.** Same metric + same period = same number
  everywhere (dashboard, Insights, assistant). Terms are defined once in `src/domain/terms.ts`.
- **The AI never calculates.** The rule-based engine computes; AI only rewords or maps a
  question, and wording with a figure the engine didn't compute is rejected.
- **Nothing is changed silently.** Imports never change sales; edits to lots/sales that affect
  history need confirmation and are logged; closed months and finalized years refuse changes
  until reopened with a reason.
- **No automatic migration or overwrite of user data.** Moving data = backup file + Restore.
- Plain-English UI copy. Figures say which period they cover.
- Accessibility: keyboard reachable, axe-clean (WCAG 2.1 AA), form text ≥ 16px on phones, no
  sideways scroll at 320px+.

## Conventions for changes

- New persisted field → add it to `src/domain/types.ts`, default it in `emptyData`/
  `defaultSettings`, validate it in `src/data/sanitize.ts`, keep older backups loading (missing
  field = default), and add a backup round-trip test.
- Domain logic goes in `src/domain` or `src/insights` with unit tests; pages stay thin.
- Browser tests run on both projects (desktop 1366×900 and iPhone 13). Use `e2e/helpers.ts`
  (`onboard`, `nav`, `addItem`) and `e2e/tourHelpers.ts` for lessons. Prefer role/testid
  locators and web-first assertions; never fixed sleeps.
- A fixed defect gets a regression test and a `BUG_TRACKER.md` entry with the commit.
- Typed text: money through `parseMoneyInput`, other numbers through `parseNumberInput`
  (`src/domain/numbers.ts`); never `Number()`/`parseFloat` on what a person typed, and never strip
  characters as they type (SP-018, SP-028). Say what's wrong instead of guessing.
- Dates: a timestamp becomes a calendar date only through `localDate()`; never `.slice(0, 10)` or
  `toISOString()` on it (`src/domain/noUtcDates.test.ts` fails if you do). Dates after today are
  refused through `futureDateError` (planning and Max Bid excepted).
- Dialog forms: Cancel buttons are `DialogCancel`, so a form with typing asks "Discard what you’ve
  typed?" (SP-023). In tests, `cancelAndDiscard` from `e2e/helpers.ts`.
- Grids: always give a base column count (`grid-cols-1 sm:grid-cols-2`, not `sm:grid-cols-2`
  alone); `src/ui/gridColumns.test.ts` checks it. Wide tables scroll inside a focusable
  `role="region"` with a label.
- Phone-width checks in tests compare `documentElement.scrollWidth` with `clientWidth`, never with
  `window.innerWidth`: on the iPhone project Chrome zooms out a too-wide page and `innerWidth`
  grows with it (SP-029).
- Buttons: `Button`/`buttonClass` classes aren't merged, so a className can't override
  `whitespace-nowrap` or the height (the stylesheet's order wins). For a long label use
  `<Button wrap>` (SP-033). `cn` only joins strings: never pass two classes for the same property.
- GitHub's runners draw text in DejaVu Sans, wider than the Inter installed in cloud sessions. A
  layout test that passes here but fails in CI: rerun it with
  `FONTCONFIG_FILE=$PWD/scripts/ci-fonts/fonts.conf` (SP-033).
- Keep commits focused, with messages explaining *why*. Run `npm run check` before pushing;
  run the affected e2e specs (both projects) for UI changes.

## Flaky tests

None known. The historical ones (SP-001 M3, SP-002 guided tour) passed 40/40 stress runs on
mobile after their fixes; SP-017 (demo-mode sweep checked a colour fade after a theme switch)
passed 20/20; SP-030 (guided tour and "no lesson changes demo records" under parallel load)
passed 16/16 with 4 workers. After `page.emulateMedia({ colorScheme })` mid-test, wait for the
`html` class before checking colours. Measure a lesson box only once it has settled (`settledBox`
in `e2e/tourHelpers.ts`). To check a suspect test:
`CI=1 npx playwright test <file>:<line> --project=mobile --repeat-each=40 --retries=0 --trace off`.
A flaky lesson test usually means a real timing problem a person would also hit (SP-002, SP-013).
