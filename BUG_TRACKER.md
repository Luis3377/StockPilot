# Bug tracker

Every confirmed defect, from discovery to verified fix. IDs are permanent (`SP-###`).

**Severity:** **S1** data loss, wrong money or a crash on a main path · **S2** a feature doesn't
work as documented or a test is unreliable · **S3** a usability, accessibility or cosmetic
problem with a workaround · **S4** minor polish.

**Status:** Open → Investigating → Fixed (commit) → Verified (retested) · or Won't fix / Needs decision.

## Summary

| ID | Title | Sev | Area | Status |
| --- | --- | --- | --- | --- |
| SP-001 | Flaky: M3 "centred New calculation" lesson test on mobile | S2 | Tests / Learning Center | Verified (fixed in `ee62b94`) |
| SP-002 | Lesson box covers the Overview cards on phones (intermittent; flaky test) | S2 | Learning Center / Mobile | Fixed |
| SP-003 | Dark mode fails WCAG AA contrast on 13 screens (primary buttons 3.6:1, Practice badge) | S3 | UI / Accessibility | Fixed |
| SP-004 | Dev dependencies have known advisories (Vite critical; wrangler/miniflare/ws high) | S3 | Tooling / Security | Fixed |
| SP-005 | Bundle is 1.3 MB (369 kB gzip), config comment says ~155 kB; no code splitting | S3 | Performance / Docs | Fixed |
| SP-006 | "Adding a collectible" lesson skips its Estimated market value step outside Collector mode | S3 | Learning Center | Fixed |
| SP-007 | Lesson's last step: a long "Next: …" lesson button runs off a phone screen | S3 | Learning Center / Mobile | Fixed |
| SP-008 | No error boundary: a render error on any screen blanks the whole app | S2 | Resilience | Fixed |
| SP-009 | Demo data shows none of the signature features (lots, Max Bid, payouts, sourcing, close) | S3 | First-run / Demo | Fixed |
| SP-010 | Missing-record pages have no page heading; "Month/Year not found" are dead ends | S3 | Accessibility / Navigation | Fixed |
| SP-011 | Item page on phones: a screen-sized placeholder letter when the item has no photo | S4 | UI / Mobile | Fixed |
| SP-012 | "Data lives only in this browser" notice is large on phones | S4 | UI / First-run | Won't fix (by design) |
| SP-013 | Forms show the previous form's values for a frame, and early typing can be overwritten | S3 | Forms / Tests | Fixed |
| SP-014 | Demo/Practice banners and the Exit demo button fail WCAG AA contrast | S3 | UI / Accessibility | Fixed |
| SP-015 | The new backup check rejected genuine backups of items added with the form | S2 | Data / Backup | Fixed |
| SP-016 | A beta-mode build could turn on paid AI if VITE_CHANNEL was overridden | S2 | Build / Beta safety | Fixed |
| SP-017 | Flaky test: demo-mode accessibility sweep checked the dark Overview while its colours were still fading | S4 | Tests (e2e) | Fixed |

## Details

### SP-001 — Flaky: M3 "centred New calculation" lesson test on mobile
- **Found:** CI history. Runs 44021746109 (`60412cd`, pull_request) and 44022983850 (`ac587e4`,
  push) failed on it. Other triggers of the same commits passed.
- **Test:** `e2e/beta-readiness.spec.ts:279` [mobile].
- **Symptom:** after tapping the centred New calculation button, the lesson stays on step
  `new` (expected `resale`), with retries failing too.
- **Root cause and fix:** both failures predate `ee62b94` ("M3 on phones: don't scroll away from a
  highlighted control in view"): the lesson scrolled back to the first of the two buttons, so the
  click landed elsewhere.
- **Verified:** stress runs on iPhone 13, no retries: **25/25**, then **40/40** twice (2026-12-20).

### SP-002 — Flaky: "guided tour: getting around" headline covered on mobile
- **Found:** CI run 44022983850 (`ac587e4`, push), passed on retry ("flaky").
- **Test:** `e2e/tutorial.spec.ts:42` [mobile].
- **Symptom:** "the highlighted control (headline) should not be covered". The lesson box
  overlapped the highlighted Overview cards for > 5 s.
- **Related known issue:** `docs/TUTORIAL_BETA_READINESS.md` → "Phones and two tall cards (M2)".
- **Still failing after `a9bade8`:** a stress run (25 repeats, no retries) failed **2/25**. So this was
  a real, intermittent layout problem a person would see, not a test problem.
- **Root cause** (found by sampling positions every 100 ms and logging every `scrollIntoView`):
  1. On a phone the lesson box picks the top or bottom of the screen **once per step**, from where the
     controls are at that moment. The profit card, which the step explains first, started off screen
     (y = 864), so "more room above" chose the **top**. The page then scrolled the card into view, to
     the bottom of the page, and the decision was never revisited: the top sheet ended up over the
     cards.
  2. The safety net, scrolling the control clear of the box, ran **once per step index**. The test
     (and a person) going Back and then Next returned to the same index, so it never ran again.
- **Fix** (`src/learn/TourRunner.tsx`): in a step's first 1.5 s, if the box covers *every* control it
  must leave free, it picks its end of the screen again from where they ended up. A box that leaves
  one free stays put, so it never jumps onto a control the person scrolled to (M3). The covered check
  resets on each visit to a step.
- **Verified:** stress runs on iPhone 13, no retries: **40/40** for this test and **40/40** for M3.
  An intermediate attempt (re-checking without the "every control" condition) fixed this test but
  broke M3 40/40, which is why the condition is there.

### SP-003 — Dark mode fails WCAG AA contrast
- **Found:** `docs/TUTORIAL_QA_1.md` → "Not fixed". White on `#3987e5` = 3.6:1 (AA needs 4.5:1
  for normal text). Fixed inside the lesson box only. The Phase 3 sweep (`e2e/audit-sweep.spec.ts`,
  axe in dark mode) found it on **13 screens** (every `bg-accent` button), plus the Practice badge
  (`text-demo` on `bg-demo-soft`).
- **Fix:** dark-theme tokens in `src/index.css`: `--accent` `#3987e5` → `#2e6fd4` (white text
  4.84:1; still ≥ 3:1 against dark surfaces for focus rings and borders), `--accent-hover` →
  `#2560c0`, `--demo` `#9085e9` → `#a297ee` (5.2:1 on the badge). Light theme unchanged.
  This is a small visible change: primary buttons are a slightly deeper blue in dark mode.
- **Regression test:** `e2e/audit-sweep.spec.ts` "dark mode" runs axe on every screen with the
  full sample business, both viewports.

### SP-004 — Dev dependencies have known advisories
- **Found:** `npm audit`, 2026-12-20. The production bundle has 0 advisories.
  - `vite` 8.3.5 (app + worker): GHSA-p4f5-76q4-ffq7, critical: a dev server exposed on the
    network permits remote code execution. Fixed in 8.4.4 (minor).
  - `wrangler` 4.160.0 → `miniflare` → `ws` (worker): high, including a DoS in `ws`. Fixed in
    wrangler 4.176.0 (minor).
- **Risk now:** low (dev tooling only; `vite dev` binds to localhost by default), but it should
  be patched before testers or contributors run the dev server.
- **Fix:** `vite` 8.4.4 (app and worker), `wrangler` 4.176.0 (worker), exact versions as before.
  `npm audit`: **0 vulnerabilities** in both. Worker tests 88/88, app checks and full e2e pass.
- **Side effect handled:** Vite 8.4 adds a per-project process lock: a second `vite preview` of
  the same project and mode refuses to start ("Found another Vite preview process…"). The e2e
  suite previews this project twice (ports 4174 and 4175, same mode, different `outDir`), and
  the upgrade check previews it once more, so those commands now pass `--bypass-lock`
  (`--strictPort` still stops a run when a port is really taken).

### SP-005 — Bundle size and README claim
- **Found:** `npm run build`, 2026-12-20: `index-*.js` 1,302 kB (369 kB gzip). The
  `vite.config.ts` comment said "~155 kB (gzip)". No route-level code splitting.
- **Impact:** slower first load on phones over mobile data, on every visit that isn't cached by
  the browser (there's no service worker, so the app doesn't open offline either).
- **Fix:** every screen except Overview loads on first visit (`React.lazy` in `src/App.tsx`, a
  `Suspense` spinner in `Layout`). First-load JavaScript: **~870 kB / ~265 kB gzip** (was 1,302 kB /
  369 kB). A screen whose file can't be fetched (an old tab after a new deploy, or a dropped
  connection) shows "This screen couldn't be loaded… Reload" instead of a generic error. The config
  comment states the real figures. Further gains (the assistant panel, charts) are in the ROADMAP.
- **Regression test:** `e2e/error-boundary.spec.ts` "a screen whose file can't be fetched…"; the
  whole e2e suite runs against the split build.

### SP-006 — "Adding a collectible" skips Estimated market value outside Collector mode
- **Found:** Phase 2 independent lesson walk (`e2e/verify-lessons.spec.ts`), Reseller and Small
  business. The lesson ended with "you paid $15.50." and never asked for the estimated value its
  summary promises.
- **Root cause:** Collector mode shows *Est. market value* on the main item form; the other modes
  keep it under **More details**. The lesson's optional `value` step came *before* the
  `more` step, so outside Collector mode its field wasn't on screen and the step was silently skipped.
- **Fix:** the step is included before More details in Collector mode, and as `value-details`
  right after More details opens in the other modes (`src/learn/lessons.ts`). The More details
  step says it also holds the estimated value there.
- **Regression tests:** `src/learn/learn.test.ts` (each mode walks the estimate exactly once, in
  the right place); `e2e/verify-lessons.spec.ts` (the closing text quotes the estimate in every mode).

### SP-007 — Long "Next: …" lesson button runs off a phone screen
- **Found:** Phase 2, iPhone 13 (390 px): on the last step of "Checking inventory levels", the
  "Next: Sourcing Performance and profit per hour" button ended at x = 395.5 px.
- **Root cause:** the button is a flex-wrap child with `whitespace-normal` but no width limit, so it
  kept its one-line width instead of wrapping inside the lesson box.
- **Fix:** `max-w-full` on the button (`src/learn/TourRunner.tsx`), so long titles wrap.
- **Regression tests:** `e2e/verify-lessons.spec.ts` checks that every button of every step of every
  lesson is inside the screen (iPhone 13), plus a 320 px-wide test of the long button.

### SP-008 — No error boundary
- **Found:** Phase 3 code review. There is no React error boundary anywhere (`src/App.tsx`).
- **Impact:** any unexpected render error on one screen unmounts the whole app (blank page), with no
  message and no way back except a manual reload. Data isn't lost (it's in IndexedDB).
- **Fix:** `src/ui/ErrorBoundary.tsx` plus messages in `src/pages/ErrorScreens.tsx`, at four levels:
  - **a screen** (around the routed page in `Layout`): "This screen ran into a problem" in its
    place, with Try again, Go to Overview and Reload. The menus keep working, and moving to another
    screen clears it;
  - **a form** (around the shared dialogs in `DialogHub`): "This form ran into a problem… nothing
    was saved from it", with Close;
  - **a lesson** (around `TourRunner`): offers **Pause the lesson**, which also leaves Practice Mode,
    so a broken lesson can't leave backup/restore locked;
  - **the app** (in `main.tsx`): a full-page message with Reload.
  Each says records already saved are still stored in this browser, and has collapsed technical
  details for a bug report.
- **Regression tests:** `e2e/error-boundary.spec.ts`, on the test build: `VITE_E2E_HOOKS=1` in
  `.env.scantest` enables a `CrashProbe` that throws when a test sets `window.__stockpilotCrash`.
  The standard build compiles the hook away; the spec checks that too.

### SP-009 — Demo data doesn't show the signature features
- **Found:** Phase 3 review of `src/data/demo.ts`: the demo has items, sales, a count and value
  snapshots only. Bulk lots, Max Bid plans, Predicted vs. actual, sourcing, payouts, Monthly Close,
  Year-End and Financial Planning all show empty states in the demo.
- **Impact:** beta testers who explore the demo first won't see most of what StockPilot does.
- **Fix:** `buildDemoData` now adds (after the existing items, so their SKUs don't change) a
  $120 estate-sale lot split by value and partly sold, a draft storage-unit Max Bid plan, a pallet
  plan that was bought (Predicted vs. actual) with sales, two sources, a sourcing trip with gas and
  logged time, and a 25% tax set-aside with a deposit. Lot items carry the sample note, so they're
  never labelled "added by you". No month is closed (it would lock the demo's older sales) and no
  payout reports are included (they must be your own). **A demo already stored on a device is
  never changed;** the new demo appears on first use or **Reset demo**.
- **Regression tests:** `src/data/demo.test.ts` (the showcase records exist, every item is labelled
  sample, nothing is closed); `e2e/audit-sweep.spec.ts` "demo mode: every screen with the demo data"
  (light and dark, both projects).

### SP-010 — Missing-record pages have no heading; "not found" months/years are dead ends
- **Found:** Phase 3 sweep. Opening an item, lot, bid plan, payout, source, trip or lot-performance
  link whose record no longer exists (for example an old bookmark, or after a restore) shows an
  `EmptyState` whose title is an `h3`: the page has no `h1`, which screen-reader users rely on to
  know where they are. "Month not found" (Controller's Report) and "Year not found" (Year-End
  report) offered no way back except the browser's back button.
- **Fix:** `EmptyState` takes a `level` (default 3, unchanged for in-page empty states); the 10
  page-level fallbacks use `level={1}`. The two report fallbacks link back to Monthly Close and
  Year-End Review.
- **Regression test:** `e2e/audit-sweep.spec.ts` "missing records" visits each detail route with a
  bad id in every mode: it must render an `h1`, a link or button in `main`, and be axe-clean.

### SP-011 — Item page on phones: a screen-sized placeholder when there's no photo
- **Found:** Phase 3 visual review (iPhone 13). Without a photo, the item page opens with a
  358 × 358 px square holding the item's first letter, pushing the name, figures and actions
  below the fold.
- **Fix:** below the desktop breakpoint the placeholder is a 96 px band (`src/pages/ItemDetailPage.tsx`);
  desktop keeps the square beside the details. Real photos are unchanged.
- **Regression test:** `e2e/inventory.spec.ts` "an item without a photo shows its name and figures
  straight away" (both projects).

### SP-012 — The device-storage notice is large on phones
- **Found:** Phase 3 visual review (iPhone 13). Until dismissed, "Your data lives only in this
  browser on this device…" takes about a quarter of the first screen on Overview and Inventory.
- **Decision:** Won't fix, by design. It's shown once, goes away for good with **Got it**, and it's
  the main data-loss warning in an app that keeps everything in the browser. Shortening it would
  change trust wording, which is the owner's call.

### SP-013 — Forms show the previous form's values for a frame; early typing can be overwritten
- **Found:** Phase 3 full browser run: `e2e/inventory.spec.ts` "restock averages the cost…" [desktop]
  failed once (passed on retry). Adjust quantity received "43" after filling "3".
- **Root cause:** nine forms reset their fields in a `useEffect` when they open: Add/Edit item,
  Record sale, Add stock/Adjust quantity, Edit lot, Import CSV, Restore, the two Monthly Close
  dialogs and the source form. Passive effects run *after* the browser paints, so for one frame the
  form showed the previous form's values (Adjust quantity showed the last restock's "2"), and input
  in that window could be overwritten. Playwright's `fill` selected "2", the reset put in "4" and
  moved the caret, and "3" was appended. A person typing instantly on a slow phone could hit
  the same thing.
- **Fix:** those resets are `useLayoutEffect`s, which run before paint; the form is never shown, and
  can't be typed into, with stale values.
- **Regression test:** `e2e/inventory.spec.ts` "a form opens with its own values, never the previous
  form's": a `MutationObserver` records the field's value the instant the form enters the page.
  It must be the item's quantity (4), not the last restock's 2.

### SP-014 — Demo/Practice banners and the Exit demo button fail WCAG AA contrast
- **Found:** while fixing SP-003. The banners put white text on `--demo`. In dark mode that was
  3.1:1 (and 2.6:1 after SP-003's lighter badge colour). The **Exit demo** button's translucent
  white background made its 12 px text 3.9:1 in light mode too. No test covered the banners: the
  sweeps use your own records.
- **Fix:** a separate `--demo-strong` token for the banner background (light `#6250d6`, 5.8:1;
  dark `#5b4bc4`, 6.5:1), so `--demo` can stay light for text on dark surfaces. Exit demo uses the
  same darker overlay as Leave practice (8.6:1).
- **Regression test:** `e2e/audit-sweep.spec.ts` "light/dark theme: the Demo and Practice banners
  meet WCAG AA contrast" (axe, both projects).

### SP-015 — The new backup check rejected genuine backups of items added with the form
- **Found:** full browser suite #5 (`e2e/data.spec.ts` round-trip and `e2e/trust.spec.ts` backup
  reminder, both projects); CI on `13de892` and `07810e8` failed on the same two tests. Introduced
  on this branch by the backup check (13de892); never released. CI green again from `4475fe8`.
- **Symptom:** after adding an item with the form, **Download backup** still downloaded a complete
  file but showed "checking it found a problem: some details would read back differently", and the
  last-backup date wasn't updated (so the reminder stayed).
- **Root cause:** the item form stores `sessionId: null` for "no trip"; reading a backup (the same
  `sanitize` that loads saved data) leaves the key out. The check compared the two literally. The
  file itself was fine: Restore reads both as "no trip".
- **Fix:** the comparison treats a key set to null the same as a missing key. Any other change in
  a value is still caught.
- **Regression test:** `src/data/backupVerify.test.ts` "an item saved by the form with no trip
  (sessionId: null) reads back identically (SP-015)" (fails without the fix), plus "still catches
  a value that would really change on the way back"; the two e2e tests above.

### SP-016 — A beta-mode build could turn on paid AI if VITE_CHANNEL was overridden
- **Found:** 2026-12-24, verifying that the beta build refuses paid AI (release-candidate prep).
  Never deployed: no beta has been built for anyone.
- **Repro:** `VITE_CHANNEL=production VITE_SCAN_API_URL=<any address> npx vite build --mode beta`
  exited 0, and the AI address was in the bundle. (`npm run build:beta` with only the address set
  was already refused.)
- **Root cause:** the guard in `vite.config.ts` checked `VITE_CHANNEL === 'beta'`, and settings
  from the environment override `.env.beta`, so relabelling the channel skipped the check. The
  deploy workflow sets neither variable, so it couldn't happen there without editing the workflow.
- **Fix:** `src/lib/betaBuildGuard.ts`: a build is a beta build if it uses `--mode beta` **or**
  says `VITE_CHANNEL=beta`; a beta build is refused if an AI address is set (from the environment
  or any `.env` file), if its channel isn't `beta`, or if test-only hooks are on. The message never
  repeats the address.
- **Regression tests:** `src/lib/betaBuildGuard.test.ts` (6 tests), and
  `scripts/beta-ai-guard-check/run.sh`: 10 real builds (environment, `.env.local`,
  `.env.beta.local`, channel overrides, test hooks, `npm run build:beta`), now a step in CI.

### SP-017 — Flaky test: demo-mode sweep checked the dark Overview mid-fade
- **Found:** 2026-12-24, GitHub CI on `claude/beta-rc-prep` (`6b8905c`): `e2e/audit-sweep.spec.ts`
  "demo mode … in both themes" failed on iPhone 13, attempt and retry, with `color-contrast` on the
  Overview's time-period buttons in dark mode. The same test passed on the candidate's CI and in
  every earlier run. Test-only: the app's dark colours pass.
- **Repro (temporary test, not kept):** switching to dark while the Overview shows, then checking
  at once, flagged exactly those buttons in 1 of 5 runs; after the fade, 0 of 5. Replaying the
  sweep's own sequence (Learning Center → dark → Overview), the buttons were still fading at check
  time in 4 of 5 runs.
- **Root cause:** the test switched the colour scheme and went straight to the Overview without
  waiting for the app to apply the `dark` class (the other dark-mode tests wait for it). The
  Overview could draw in light colours first; its period buttons have `transition-colors`, so their
  text faded for 150 ms against an already-dark background, and the check could land mid-fade.
- **Fix:** the test waits for the `dark` class before the dark sweep, and the sweep lets running
  CSS transitions finish before each accessibility check (no fixed sleeps).
- **Regression evidence:** the demo-mode sweep 20/20 on iPhone 13 and the whole sweep file on both
  projects after the fix (`QA_RESULTS.md`, 2026-12-24).
