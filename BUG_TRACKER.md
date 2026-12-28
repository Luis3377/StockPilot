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
| SP-018 | A decimal comma multiplied amounts by 100 (12,50 saved as 1,250.00); the CSV preview hid amounts | S1 | Money / Forms / CSV | Fixed (`c28f0ab`) |
| SP-019 | The sourcing timer saved tomorrow's date in the evening (Americas) | S2 | Dates / Sourcing | Fixed (`1672ad3`) |
| SP-020 | Dates shown a day late in the evening (bid plans, payout imports, CSV names, and fallback dates in logic) | S3 | Dates | Fixed (`1672ad3`) |
| SP-021 | Future dates accepted silently on sales, purchases and imports | S3 | Data integrity | Fixed (`752f194`) |
| SP-022 | The app manifest was blocked by the beta's sign-in (Cloudflare Access) | S3 | Install / Beta | Fixed (`8e582f4`) |
| SP-023 | Esc, ✕ or Cancel threw away a filled-in form without asking | S3 | Forms | Fixed (`80d76d4`) |
| SP-024 | Narrow phones scrolled sideways and hid the Beta label | S3 | UI / Mobile | Fixed (`03a8223`) |
| SP-025 | A net inventory gain was labelled "Net documented inventory loss" | S3 | Wording / Finance | Fixed (`4599b27`) |
| SP-026 | "Erase all data" was disabled when only payouts, plans or time logs were stored | S3 | Data management | Fixed (`84e1689`) |
| SP-027 | Dialog buttons touched the bottom edge (0 px instead of 12 px) | S4 | UI | Fixed (`106bd7e`) |
| SP-028 | Typed quantities and counts changed silently ("1.5" counted 15; "1e3" saved as 1,000; settings rounded fractions) | S2 | Forms / Data integrity | Fixed (`76b54e5`) |
| SP-029 | Two phone pages scrolled sideways unnoticed (Max Bid plan, payout detail); the tests' width check was blind on iPhone | S3 | UI / Mobile / Tests | Fixed (`03a8223`) |
| SP-030 | The lesson box lagged behind a sliding dialog on a busy device; two lesson tests failed under load | S2 | Learning Center / Tests | Fixed (`e45dfa4`; test helper `settledBox` corrected after a CI flake) |
| SP-031 | Insights showed sales and asking-price wording to a collector who doesn't sell | S4 | Wording / Collector | Fixed (`df3f863`) |
| SP-032 | Post-deploy QA observations: wording, focus, notifications over buttons, defaults, currency symbol (12 items) | S4 | Polish | Fixed (`2942c4c`, `d977d3f`) |
| SP-033 | Labels ran out of their buttons on narrow phones (Count Check choices, lesson "Next", payout button); header name cut with wider fonts; GitHub CI red on RC2 | S3 | UI / Mobile / CI | Fixed (`0c1de32`) |
| SP-034 | A refused form could give no visible sign: the message was out of view (bottom of a long form, under a closed section, or the Max Bid page) | S3 | Forms / Mobile | Fixed (`8510e9b`) |
| SP-035 | On computers, switch labels wrapped onto two lines ("Start counting", Payouts) and Count Check's search icon sat low | S3 | UI / Desktop | Fixed (`47550e3`) |
| SP-036 | Last night's backup was called "today" until 24 hours had passed | S4 | Backups / Wording | Fixed (`ccedc7e`) |
| SP-037 | The same quantity mistake got different messages; after Save, `1e3` said "Quantity sold is required."; Add stock kept an old message | S4 | Forms / Wording | Fixed (`33739b7`, `c2e99e5`) |
| SP-038 | Esc asked "Discard what you’ve typed?" after the typing had been deleted again | S4 | Forms | Fixed (`89e9cd3`) |
| SP-039 | Timer start and closed-month dates used the browser's 12/25/2026 format | S4 | Wording / Dates | Fixed (`2a2ee2c`) |
| SP-040 | Worker budget test waited a fixed 20 ms; failed once in three runs on a busy machine | S2 | Tests | Fixed (`6737a47`) |
| SP-041 | An unsaved Max Bid plan is lost without warning when you go to another screen | S3 | Forms / Max Bid | Fixed in RC4 (`697b59e`); confirmed live on `dc5925d` by Cowork (asks, keeps, discards; untouched leaves). Back, saved plans and phone still to retest |
| SP-042 | Voice: the preview of a purchase, sale, answer or search is probably not read out by screen readers | S3 | Voice / Accessibility | Fixed, live in the beta since 2026-12-26 (`d4a1126`, run 5); real screen reader check pending |
| SP-043 | Voice: misleading hints for other currencies and over-large cents, and listening stops silently when the app is hidden | S4 | Voice | Fixed, live in the beta since 2026-12-26 (`d4a1126`, run 5) |
| SP-044 | A bare correction can multiply a purchase or sale quantity | S2 | Voice / Drafts | Fixed, live in the beta since 2026-12-26 (`d4a1126`, run 5) |
| SP-045 | Price phrasing, count changes before price and possessives can block matching | S3 | Voice / Drafts | Fixed, live in the beta since 2026-12-26 (`d4a1126`, run 5) |
| SP-046 | Worker integration check failed once in CI: the dev server's proxy reported a refused upload as a 500 | S4 | Tests / AI backend | Fixed (test only), `claude/rc4-voice-docs` |
| SP-047 | Voice conversation: from the 9th exchange, screen readers get no new reply (or the whole log again) | S3 | Voice / Accessibility | Fixed, live in the beta since 2026-12-27 (`f2c84b9`, run 6); retest pending |
| SP-048 | Voice conversation: screen reader announcements happen while the microphone is open, and replies are spoken twice | S3 | Voice / Accessibility | Open, live in `d4a1126`; needs a real screen reader check |
| SP-049 | Voice conversation on phones: the unsaved draft card slides out of view while Review stays available | S3 | Voice / Layout | Fixed, live in the beta since 2026-12-27 (`f2c84b9`, run 6); retest pending |
| SP-050 | Voice conversation: small wording gaps and a label mismatch | S4 | Voice | Fixed, live in the beta since 2026-12-27 (`f2c84b9`, run 6); retest pending |
| SP-051 | Voice conversation on phones: the window jumps back to the transcript and hides the item picker you scrolled to | S3 | Voice / Layout | Fixed, live in the beta since 2026-12-27 (`f2c84b9`, run 6); retest pending |
| SP-052 | Voice conversation: answering "How many did you sell?" with "two total" changes the sale price instead | S3 | Voice / Drafts | Live in `d4a1126`. Fixed, live in the beta since 2026-12-27 (`f2c84b9`, run 6); retest pending |
| SP-053 | Voice conversation on phones: the newest reply slides out of view when the keyboard shrinks the window, and the item picker starts below the fold | S4 | Voice / Layout | Open, live in `f2c84b9` (since 2026-12-27); noted in Claude’s review; not a blocker |
| SP-062 | Continuity (not deployed): after a call that left a draft but had its spoken reply cut off, the next typed question failed | S2 | AI gateway / Continuity | Fixed in `claude/ai-core` @ `2bfe381`, merged in `claude/ai-next` @ `0f7adb9`; never deployed |
| SP-065 | Owner AI test: cache writes charged as plain input, and the hold priced input below the cache-write rate | S3 | AI gateway / Cost | Fixed in `claude/ai-next` @ `0b93fac`; live `80cd568` unchanged |
| SP-066 | Ask: "What should I restock first?" put a low item before an out-of-stock one | S3 | Insights / AI tools | Fixed in `claude/ai-next` @ `b53cf8d`; live `80cd568` unchanged |
| SP-063 | Continuity (not deployed): the browser's quote wording differs from the contract in two places, and it accepts control characters the gateway refuses | S3 | AI client / Continuity | Fixed in `claude/ai-next` @ `9191b3f` (committed at Cowork's request); never deployed |
| SP-064 | Restore drill test flaky under load: a restored screen was read before its photos loaded | S4 | Tests | Fixed in `claude/ai-next` @ `0f7adb9` (test only); 24/24 stress runs |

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

### SP-018 — A decimal comma multiplied amounts by 100
- **Found:** 2026-12-25, post-deploy QA of the first beta (`d91e75b`), live and local.
- **Repro:** Add item with cost `12,50` → saved as 1,250.00. `0,99` → 99.00, `1.234,56` → 1.2346. A CSV
  with `"12,50"` did the same, and the import preview didn't show amounts.
- **Root cause:** `parseMoneyInput` (`src/domain/money.ts`) removed every comma before reading the number.
- **Fix:** a comma is accepted only as US thousands grouping (`1,250`, `1,234.50`); anything else is
  refused with "isn't a clear amount. Use a period for cents, like 12.50…" (`moneyInputError`), in every
  form, Planning, lots, restock, the CSV import and eBay reports. The CSV preview shows cost, asking
  price and market value. Stored data is untouched.
- **Regression tests:** `money.test.ts` (QA's table and more), `inventoryImport.test.ts`, `ebay.test.ts`
  (`1,234.50` still imports), `e2e/money-input.spec.ts` (form and CSV preview, both projects).

### SP-019 — The sourcing timer saved tomorrow's date in the evening
- **Found:** 2026-12-25, post-deploy QA (11:43 PM Central saved as Dec 25).
- **Root cause:** `date: t.startedAt.slice(0, 10)` took the UTC date of a timestamp.
- **Fix:** `localDate()` (`src/domain/dates.ts`) everywhere a timestamp becomes a calendar date.
- **Regression tests:** `src/domain/timezones.test.ts` (12 zones from UTC−11 to UTC+14, New Year's Eve,
  month-end and daylight-saving days), `e2e/timezones.spec.ts` (Chicago, Los Angeles and Tokyo in a real
  browser), `npm run test:tz` (whole unit suite in Chicago, Los Angeles and Tokyo, also in CI).

### SP-020 — Dates shown a day late in the evening
- **Found:** with SP-019 (same root cause): "updated Dec 25" on a plan saved Dec 24, payout "already
  imported on Dec 25", count CSV names, lot pages, diagnostics, and fallback dates in sourcing,
  performance and planning logic.
- **Fix:** as SP-019, in every place QA listed and others found by search.
- **Regression tests:** `src/domain/noUtcDates.test.ts` fails if `.slice(0, 10)` or `toISOString()`
  is used on a timestamp anywhere in `src/` again; the SP-019 tests.

### SP-021 — Future dates accepted silently
- **Found:** 2026-12-25, post-deploy QA. A sale dated Mar 1, 2027 counted in "All time" but not "This
  month", so totals seemed to disagree.
- **Root cause:** no domain check; the form's `max` was skipped by `noValidate`; the CSV import had none.
- **Fix:** `futureDateError` in the domain for sales, item and lot purchase dates, time entries and
  trips ("The sale date can’t be in the future. Today is …"); the CSV import lists such rows; date
  pickers stop at today. Existing future-dated records still open and can be edited if the date isn't
  changed. Planning, Max Bid plans and report filters keep future dates.
- **Regression tests:** `src/domain/futureDates.test.ts`, `e2e/timezones.spec.ts` (the local "today").
  Six older unit tests had records dated after their own test clock; their clocks were aligned,
  assertions unchanged.

### SP-022 — The app manifest was blocked by the beta's sign-in
- **Found:** 2026-12-25, post-deploy QA (console: `net::ERR_FAILED` on `/manifest.webmanifest`).
- **Root cause:** browsers fetch a manifest without cookies unless told otherwise, so Cloudflare Access
  redirected it to the sign-in.
- **Fix:** `crossorigin="use-credentials"` on the manifest link (`index.html`). Access is unchanged.
- **Regression test:** `e2e/install.spec.ts`: a stand-in for Access refuses any request without its
  cookie; the browser's own manifest reader (CDP) must load the manifest with name, icons and
  stand-alone display, and a signed-out request must still be refused. Failed before the fix.
- **Not verified:** a real install on Android/Chrome behind the real Access (needs the deployed beta).

### SP-023 — Esc, ✕ or Cancel threw away a filled-in form
- **Found:** 2026-12-25, post-deploy QA (Add item, Add bulk lot).
- **Root cause:** `Dialog` closed on Escape unconditionally; only outside clicks were blocked.
- **Fix:** a form with typing in it asks "Discard what you’ve typed?" on Esc, ✕ and Cancel (Keep editing
  is focused, and returns focus to the field). An untouched form still closes at once. Confirmations,
  restore and import dialogs aren't affected.
- **Regression tests:** `e2e/layout.spec.ts` (Add item via Esc/✕/Cancel, bulk lot, sale). Seven
  existing tests that cancel after typing now answer the question (`cancelAndDiscard`).

### SP-024 — Narrow phones scrolled sideways and hid the Beta label
- **Found:** 2026-12-25, post-deploy QA check 3.8 (Count Check 342 px at 320; Small business 341 px).
- **Root cause:** the phone header couldn't shrink; `Segmented` labels never wrapped; 37 grids had only
  breakpoint columns (implicit `auto` columns grow with content).
- **Fix:** the header shrinks (short mode names, wordmark hidden only below 360 px), segmented labels
  wrap, every grid has a base `grid-cols-1`.
- **Regression tests:** `e2e/layout.spec.ts` "beta build on narrow phones": the beta build, all three
  modes, 320/340/360/375/390/430 px, 14 screens, page width, header overlap, Beta label, full name from
  360 px. `src/ui/gridColumns.test.ts` (no grid without a base column count). Failed before with QA's numbers.

### SP-025 — A net inventory gain was labelled a loss
- **Found:** 2026-12-25, post-deploy QA (−$6.50 lost, +$24.70 found → "Net documented inventory loss $18.20").
- **Root cause:** a fixed label over a signed figure.
- **Fix:** `netInventoryLabels` chooses "Net inventory gain" / "loss" / "Net inventory adjustments" by
  sign, and the line below matches. The arithmetic was already right.
- **Regression tests:** `src/insights/adjustments.test.ts`, `e2e/betafixes.spec.ts`.

### SP-026 — "Erase all data" was disabled with only other records stored
- **Found:** 2026-12-25, post-deploy QA (only an eBay report imported).
- **Root cause:** the button checked items, sales and counts only.
- **Fix:** `src/data/storedRecords.ts` lists every kind of stored record; the button is enabled when
  any exists and the confirmation names what will be deleted.
- **Regression tests:** `src/data/storedRecords.test.ts` (every field of the data model is counted, so
  a new record type can't be missed), `e2e/payouts.spec.ts`.

### SP-027 — Dialog buttons touched the bottom edge
- **Found:** 2026-12-25, post-deploy QA, every dialog on a computer.
- **Root cause:** `.pb-safe` overrode the footer's `py-3`.
- **Fix:** the dialog footer uses `pb-[max(0.75rem,env(safe-area-inset-bottom))]`; the phone tab bar keeps `.pb-safe`.
- **Regression tests:** `e2e/layout.spec.ts` (gap ≥ 12 px; tab bar unchanged).

### SP-028 — Typed quantities and counts changed silently
- **Found:** 2026-12-25, RC2 Phase 4, looking for SP-018's root cause in other number fields.
- **Repro:** Count Check: type `1.5` → counted 15 (non-digits were deleted as you typed); `1e3` → 13.
  Quantity field: `1e3` → 13 (letters deleted as you typed). Where the text reached `Number()` (CSV
  quantities, hours and minutes, shares, reserve percentages, settings), `1e3` was read as 1,000; a CSV
  quantity of `1,00` became 100. "Slow-moving after 1.5 days" saved as 2.
- **Root cause:** characters stripped on input, and `Number()`, which accepts exponents, hex, `Infinity`.
- **Fix:** `parseNumberInput` (`src/domain/numbers.ts`) reads plain US-formatted numbers only and every
  typed quantity, count, percentage, hours/minutes and setting uses it; nothing is stripped while typing;
  problems are said ("Enter a whole number, like 3."). `1,000` and `3.0` still work, imports included.
- **Regression tests:** `src/domain/numbers.test.ts`, `inventoryImport.test.ts` (quantities),
  `e2e/polish.spec.ts` (form, count row, settings). Each failed before the fix.

### SP-029 — Two phone pages scrolled sideways unnoticed; the width check was blind on iPhone
- **Found:** 2026-12-25 while fixing SP-024.
- **Root cause (tests):** on the iPhone project Chrome zooms out to fit a too-wide page, and
  `window.innerWidth` grows with it, so `scrollWidth > innerWidth` never fired. The checks now compare
  `document.documentElement.scrollWidth` with `clientWidth` (`e2e/helpers.ts`, the 320 px sweep, the
  lesson sweep).
- **Product defects it hid:** Max Bid plan results (375 px at 320) and payout detail (327 px). Fixed by
  the grid change in SP-024. Four wide tables then became scroll areas and are now keyboard-focusable
  labelled regions (axe `scrollable-region-focusable`).
- **Regression tests:** the corrected width checks and the narrow-phone sweep.

### SP-030 — The lesson box lagged behind a sliding dialog; two lesson tests failed under load
- **Found:** 2026-12-25, RC2 regression runs with 4 workers. Also failing on the RC1 baseline (`4c938a7`:
  the guided tour 6 of 8), so not caused by RC2.
- **Root cause:** (1) the lesson box re-measured its field every 250 ms or on scroll/resize; a dialog
  sliding in moves the field without either, so on a busy device the box sat in the old place, then
  jumped 24 px. (2) "No lesson changes demo records" clicked "All time" right after opening Sales &
  Profit; the Overview has the same button, so the "before" figures were sometimes this month's. No
  data was ever changed.
- **Fix:** the box also re-measures when an animation or transition ends; the tour test waits for the
  box to settle before measuring (`settledBox`), keeping its check; the demo test waits for the Sales page.
- **Regression evidence:** both tests 16/16 with 4 workers.
- **Follow-up (2026-12-25, `0c1de32` CI):** the guided tour failed once on GitHub's desktop job and
  passed on its retry (622 then 598). The app was right: once a dialog stops sliding, the box follows
  within a frame or two, which a 6× slower CPU confirmed (12/12). The helper was wrong: `expect.poll`
  checks once straight away, so `settledBox` compared two readings taken milliseconds apart (it
  returned after 147 ms on a still element) and could catch the box in those frames. Its first reading
  no longer counts, so "settled" means still for 300 ms (405 ms on a still element). The test's check
  is unchanged. Guided tour after the fix: 16/16 desktop with Inter, 24/24 on both projects with
  DejaVu Sans (CI's font), 4 workers.

### SP-031 — Insights showed sales wording to a collector who doesn't sell
- **Found:** 2026-12-25, RC2 Phase 4 three-mode review.
- **Repro:** Collector mode, sales tracking off, one item: Insights showed "Sitting the longest … without
  a sale", "no asking price, so it isn't included in projected profit", "inventory and sales records".
- **Fix:** that collector sees no slow-moving section, a market-value gap instead of the asking-price
  one, and "collection records". Anyone who sells sees what they saw before.
- **Regression tests:** `src/insights/polish.test.ts`, `e2e/polish.spec.ts`.

### SP-032 — Post-deploy QA observations (12)
- **Found:** 2026-12-25, post-deploy QA "smaller observations".
- **Fixed:** Collector first screen; beta welcome note without a feedback form; Max Bid scanner text when
  the scanner is off; "No count yet" before any count; "Sitting the longest" wording; suggested questions
  per mode; "Early version" instead of "prototype"; onboarding steps start at the top; dialogs focus
  the first field; notifications move above an open dialog and the count-reasons message is inline
  (no toast left behind); Year-End opens on a year worth reviewing; switching to Small business sets the
  low-stock default of 5; demo planning history shows the currency.
- **Regression tests:** `src/insights/polish.test.ts`, `e2e/polish.spec.ts`, `e2e/layout.spec.ts`
  (notifications never cover dialog buttons). Each failed before its fix.

### SP-033 — Labels ran out of their buttons on narrow phones; GitHub CI red on RC2
- **Found:** 2026-12-25, GitHub CI on `claude/beta-rc-2`. The mobile e2e job failed from `106bd7e`
  to `df3f863` while every local run passed. Two causes:
  1. `106bd7e`–`80d76d4`: SP-027 moved dialog buttons up into the notification's place on phones,
     so "Record sale" was covered (payout tests timed out). Fixed by `2942c4c` (notifications move
     above an open dialog), before this was noticed.
  2. `03a8223`–`df3f863`: GitHub's Linux runner draws text in DejaVu Sans, about 18% wider than the
     Inter installed here. "StockPilot" was cut at 360–375 px, and the payout page scrolled 2 px
     sideways at 320 px. Reproduced with `scripts/ci-fonts/fonts.conf` (hides Inter).
- **Found looking further (with any font):** Count Check's "What to count" at 320–360 px:
  "Everything" needed 84 px in a 69 px choice and spilled into its neighbour (the page width was
  fine, so SP-024's test passed). The lesson's "Next: Sourcing Performance and profit per hour"
  never wrapped: SP-007's fix set `whitespace-normal`/`h-auto` through className, but classes
  aren't merged and the stylesheet's order made Button's `whitespace-nowrap` win.
- **Fix:** Segmented choices never get narrower than their longest word and wrap onto a second row
  when needed (tighter padding below 400 px); Button has a `wrap` option (used for the lesson's
  "Next" and the payout button); the phone header's gaps and the name size below 400 px leave room
  for wider fonts; conflicting gap classes removed.
- **Regression tests:** the narrow-phone sweep (`e2e/layout.spec.ts`) fails when a button's text
  runs out of it; `buttonsInside` (`e2e/tourHelpers.ts`) checks the same for lesson-box buttons.
  Both failed first and pass with Inter and with DejaVu Sans. A one-off crawl of every dialog
  reachable in one click from 13 screens, at 320 px, all three modes, with both fonts: clean.

### SP-034 — A refused form could give no visible sign
- **Found:** 2026-12-25, Cowork's RC2 retest. Record sale with no price, pressed from the bottom of
  the form: nothing visible happened (the message was above, out of view). With a future sale date
  pressed from the top on a short window: the same.
- **Found looking further:** Add item with a future purchase date: the message sat inside the closed
  "More details" section. Max Bid's page form (not a dialog) had the same problem with a typed
  mistake lower on the page.
- **Fix:** `src/ui/revealProblem.ts`: after a refused save, the first field marked invalid (or a new
  message) is scrolled to the middle of the form and focused. Every dialog does this through
  `Dialog.tsx` (Save buttons in the footer and form submits); Max Bid calls it directly. A closed
  section holding the problem opens first.
- **Regression tests:** `e2e/form-problems.spec.ts` (13 cases, desktop at 1366×700 and iPhone 13):
  the field is focused, marked invalid, and both it and its message are inside the form's visible
  area. Each failed before the fix. Not checkable in Playwright: a phone with the keyboard open
  (the field is centred, so it stays above a keyboard on the phones tested by hand before).

### SP-035 — Switch labels wrapped on computers; Count Check's search icon sat low
- **Found:** 2026-12-25, Cowork's RC2 retest, at 1366 and 1024 px. SP-033 let switch choices wrap
  (needed below 400 px) and gave each choice an equal share (`flex-1`), so "Start counting" and
  Payouts' choices broke onto two lines on wide screens. The search row stretched its items, so the
  icon followed the taller row.
- **Fix:** choices size to their label (`flex-auto`) and still wrap on narrow phones; the search row
  centres its items from the `sm` breakpoint up.
- **Regression tests:** `e2e/segmented-labels.spec.ts`: at 1366 and 1024 px, no switch label on 11
  screens and the sale form takes two lines; the search icon is centred within 1.5 px; Payouts with
  an imported report. Failed first on Count Check and Payouts.

### SP-036 — Last night's backup was called "today"
- **Found:** 2026-12-25, Cowork's RC2 retest: a backup at 11:56 PM, seen at 2 PM the next day, said
  "today". The age was whole 24-hour periods, not calendar days.
- **Fix:** `backupAgeText` counts calendar days between the two local dates (`localDate`,
  `daysBetween`). The reminder threshold (`daysSinceBackup`) is unchanged.
- **Regression tests:** `src/data/backupStatus.test.ts` in Chicago, Tokyo and Los Angeles: 11:56 PM
  → 2 PM next day says "yesterday"; 00:05 → 23:55 the same day says "today"; 33 hours over two
  midnights says "2 days ago"; across the March clock change; a timestamp in the future says "today".

### SP-037 — The same quantity mistake got different messages
- **Found:** 2026-12-25, Cowork's RC2 retest: `1e3` in Add item said "Enter a number, like 3." in the
  field and "Enter a whole number" after pressing Add item.
- **Found looking further:** Record sale and Add stock said "Quantity sold is required." after Save
  for `1e3` (the field wasn't empty: the form's parse returned nothing); Add stock kept the last
  Save's message up while the text changed.
- **Fix:** one wording, `wholeNumberError` (`src/domain/numbers.ts`), used by the quantity field and
  by every form that checks a whole number on save. The field shows a format mistake ahead of the
  form's message; for too many, the form's more specific message comes first ("Only 5 of … are
  available"). Add stock and Adjust clear a field's message once that field changes.
- **Regression:** `c2e99e5` restores the form's message for too many: `33739b7` had put the field's
  "Can’t be more than 5." first, caught by the existing sale test in the full run.
- **Regression tests:** `e2e/polish.spec.ts` (item form, sale, add stock, adjust with `1e3`, `1.5`,
  `-2`; failed first with "Quantity sold is required."); `e2e/sales.spec.ts` "a sale can never take
  stock below zero"; `src/domain/numbers.test.ts`.

### SP-038 — "Discard?" after the typing was deleted again
- **Found:** 2026-12-25, Cowork's RC2 retest.
- **Fix:** `Dialog.tsx` remembers each field's value when it's first focused and asks only if a field
  still differs (or a field it can't compare changed). Changes made with the +/− buttons and switches
  are compared after the click.
- **Regression test:** `e2e/layout.spec.ts` (SP-023 group): type and delete, or change a quantity and
  change it back: Esc closes at once; press Increase: Cancel asks.

### SP-039 — Two dates in the browser's own format
- **Found:** 2026-12-25, Cowork's RC2 retest: the running timer said "started 12/25/2026, 9:30:00 PM".
- **Found looking further:** the assistant's answer about a closed month gave the close date the same way.
- **Fix:** both use `formatDateTime` / `formatDate` like every other date.
- **Regression test:** `e2e/sourcing.spec.ts` checks the timer's wording and that no M/D/YYYY date shows.

### SP-040 — Worker budget test depended on a fixed 20 ms wait
- **Found:** 2026-12-25, this session: failed once in three runs of `npm run test:worker` while the
  browser suite was using the CPU (only one of two gated scans had reached the fake AI).
- **Fix:** the test waits until the 8 refused scans have answered, then checks that exactly 2 reached
  the AI. No fixed sleeps (project rule).
- **Verified:** 5 runs in a row under load, 3 more afterwards: 88/88 each time.

### SP-041 — An unsaved Max Bid plan is lost without warning
- **Found:** 2026-12-26, Cowork's RC3 retest (live beta, build `020e760-my4qxexo`).
- **Steps:** Inventory → Max Bid → New calculation. Type a lot name and a buyer's premium. Click
  Smart Insights in the menu, then go back to Max Bid → New calculation.
- **Expected:** the "Discard what you’ve typed?" question the dialogs ask (SP-023), or the typing
  kept. **Actual:** the screen changes at once and everything typed is gone.
- **Cause (Cowork, from the code):** the Max Bid calculator is a page, not a dialog, so the dialogs'
  discard question doesn't apply. `BidPlanPage.tsx` works out that the form has unsaved changes but
  nothing stops leaving the page, and its "Unsaved changes" note only shows for a plan saved before.
- **Decision:** ChatGPT (project lead), 2026-12-26: in RC4, still S3. Reuse the dialogs' wording and
  behaviour; keep the typing when the person chooses to stay; no question for an untouched or fully
  cleared form; desktop and mobile tests.
- **Fix (`697b59e`, `claude/beta-rc-4`):** leaving the calculator with unsaved work now asks the
  dialogs' question, word for word ("Discard what you’ve typed?" / "Nothing in this form has been
  saved yet.", Keep editing / Discard; the wording is now one shared constant, `DISCARD_QUESTION`).
  A small guard (`src/lib/leaveGuard.ts`, installed before the router) catches in-app links, the
  browser's Back and Forward (it puts the address back and asks), and reload or closing the tab (the
  browser's own question). Keep editing or Esc stays with everything typed; Discard leaves. "Unsaved"
  is `hasUnsavedWork` (`src/pages/bids/bidDraft.ts`): for a new plan, fields emptied again count as
  untouched and blank rows are ignored, so an untouched or cleared form leaves without asking; for a
  saved plan, any change. Saving, deleting and lessons move on without asking (they navigate in code,
  which the guard doesn't intercept). Duplicate was already disabled while a plan has changes.
- **Regression tests:** `e2e/leave-unsaved.spec.ts` (4 tests × desktop and iPhone 13: Cowork's steps
  with Keep editing, Esc and Discard; Back and the page's own link; untouched and cleared forms;
  saved plans and saving) and `src/pages/bids/bidDraft.test.ts` (4). With the fix removed, 6 of the 8
  browser tests fail (the two "no question" cases pass either way, as they should).
- **Limits:** Safari on iPhone doesn't ask on reload or closing the tab (no browser does it there).
  A link opened in a new tab isn't asked about (nothing is lost).

### SP-042 — Voice: previews probably aren't read out by screen readers
- **Found:** 2026-12-26, Claude Code's review of `dc5925d` (voice entry), from the code.
- **Where:** `src/pages/voice/VoiceDialog.tsx`: the result area is
  `{result && <div aria-live="polite">…</div>}`, so the live region is created together with its
  content. Most screen readers announce changes inside a live region that already exists, not one
  that appears with its text. Help messages are `role="alert"` and are announced. The purchase,
  sale, answer and search previews are not.
- **Expected:** after Preview, a screen reader user hears the draft ("New item · 3 × lamps · $45.00
  total…") or the answer without hunting for it.
- **Suggested fix:** keep the live region always rendered (empty until there's a result), and put
  the result inside it. Confirm with VoiceOver (iPhone, Mac) or NVDA (Windows).
- **Not fixed by Claude:** ChatGPT is working in `src/pages/voice` (conversation mode).
- **Fixed on PR #21** (`d4a1126`): the quick preview's live region is always present; the
  conversation transcript is an always-present `role="log"`. Confirmed in Claude's review.

### SP-043 — Voice: three small wording gaps
- **Found:** 2026-12-26, Claude Code's review of `dc5925d`, reproduced with the parser.
- "I bought a lamp for 10 euros" or "… 12 pounds" gets "Try “for 45 total at a garage sale
  yesterday”…", the hint about where it was bought, instead of saying to give the amount without a
  currency. Only "$" and "dollars" get the currency hint. "5 dollars and 100 cents" gets the same
  misleading hint. All of them are refused, so nothing wrong is saved.
- If the app is hidden while listening (another app, the lock screen), listening stops, which is
  right, but nothing says so: the note goes back to the privacy text. Suggested: "Listening stopped
  when you left the app."
- For the record, not a defect: a name that starts with a number word is read as a quantity ("I
  bought eight track player for 20" → 8 × "track player"), and "I bought lamps for 10" → 1 ×
  "lamps". The preview shows the quantity before anything is saved.
- **Not fixed by Claude:** ChatGPT is working in those files.
- **Fixed on PR #21** (`d4a1126`): euros, pounds and yen get the currency hint; over-large cents get
  their own hint; leaving the app while dictating says "Listening stopped when you left the app."
  Confirmed in Claude's review.

### SP-042 and SP-043 — Quick entry review (ChatGPT’s note on the fix)
Claude Code flagged these on `dc5925d` in `claude/rc4-voice-docs`. The preview and its live
region used to mount together. The region now exists before Preview. The parser gives
specific guidance for an unsupported currency or malformed cents. Backgrounding a live
microphone now explains why it stopped. See `e2e/voice.spec.ts`, `e2e/conversation.spec.ts`
and `src/domain/voice.test.ts`. Physical VoiceOver or NVDA testing remains open.

### SP-044 — Ambiguous counts
Cowork reproduced this on `643da89`. “Make it 40” after selling one lamp for 30
changed the count to 40 because the count pattern ran before the price pattern.
The draft now remains intact and Review is disabled until clarification. Tests cover
sufficient inventory, multiple items, spoken numbers, explicit units and cancellation
in `src/domain/conversation.test.ts` and `e2e/conversation.spec.ts`.

### SP-045 — Missing details across turns
On `643da89`, “at 10 each” was stored as part of the item, a count edit before the price
was dropped, and “my Nintendo 64” failed to match Nintendo 64. Shared price and count
parsing and a clarification step now handle these cases. The two voice unit suites
and the sale review browser test cover the fix. See `docs/beta/VOICE_RETEST.md`.

### SP-046 — Worker integration check: a refused upload reported as a 500 by the dev server
- **Found:** 2026-12-26, CI run 52009925899 (`scanner-backend`), on a documentation-only commit whose
  code is identical to `dc5925d`, which passed the same check twice. It had passed in every earlier run.
- **What happened:** "an oversized upload with no Content-Length is refused before it finishes" got
  `500 after 14090240 bytes: Error: Network connection lost.` The Worker did the right thing: its log
  shows `{"evt":"upload_rejected","reason":"too_large"}`, and no scan was used. `wrangler dev` puts a
  proxy in front of the Worker; when the Worker closed the connection mid-upload, the proxy reported
  it as a 500 instead of passing on the 413 or a reset. The check accepted only those two.
- **Not a product defect:** the deployed Worker has no such proxy, and no AI call or scan happened.
- **Numbering:** first filed as SP-044 (commit `681ad10`); renumbered because ChatGPT's voice
  conversation branch (PR #21) uses SP-044 and SP-045.
- **Fix (test only):** `worker/scripts/integration-test.mjs` also accepts the proxy's 500 "Network
  connection lost". It still requires the Worker's own refusal in its log and the upload stopped
  well short of its size. Passed 4/4 runs locally.

### SP-047 — Voice conversation: the transcript stops announcing new replies after 8 exchanges
- **Found:** 2026-12-26, Claude Code's review of `d4a1126` (PR #21), measured in the beta build.
- **Where:** `src/pages/voice/ConversationDialog.tsx` keeps the last 8 exchanges
  (`slice(-8)`) and keys them by position (`key={index}`). From the 9th exchange no entry is added
  to the `role="log"` region: React rewrites the text of all 8 existing entries in place (measured:
  turns 1–8 add one entry each; turns 9 and 10 add none and change every entry's text).
- **Effect:** depending on the screen reader, either the whole recent conversation is read again
  on every turn, or the new reply isn't announced at all.
- **Suggested fix:** give each exchange a stable id (a running counter) and key by it, so the oldest
  entry is removed and the new one added.

### SP-048 — Voice conversation: announcements while the microphone listens
- **Found:** 2026-12-26, Claude Code's review of `d4a1126`, with stand-in speech in the beta build.
- **What:** each time the microphone opens, the `role="status"` line changes to "Say “pause” to
  stop listening.", and interim words appear inside the transcript's live region. Screen readers
  announce both while the microphone listens; on a phone speaker, that speech may be transcribed as
  the person's reply. Each reply is also spoken twice: by the app's voice and by the screen reader
  reading the transcript.
- **Risk:** confusing turns or a loop of "I kept the draft unchanged" for screen reader users. No
  record can change without the review form, so nothing is saved by it.
- **Suggested fix:** keep interim words out of the live region (`aria-hidden`), keep the status line
  unchanged while listening, and let people turn off "read replies aloud" and "listen again after
  each turn". Check with VoiceOver on an iPhone (speaker, not headphones) and NVDA.

### SP-049 — Voice conversation on phones: the draft card is out of view
- **Found:** 2026-12-26, Cowork noticed it; measured by Claude Code on the iPhone 13 profile.
- **What:** after six turns, 16 of the "Unsaved purchase" card's 88 px are visible above the reply
  box, while "Review item" is enabled. After a what-if ("what about 100 total"), the visible replies
  show the what-if figures, and the card, which shows the real draft ($40 total), is the part hidden.
- **Not a data risk:** the review form shows the real values before anything is saved.
- **Suggested fix:** a one-line draft summary pinned just above the reply box (or the card above the
  transcript), or a shorter transcript while a draft exists.

### SP-050 — Voice conversation: small gaps
- After "Only 2 available. How many did you sell?", "make it 2" asks "2 items or $2.00?" (a bare "2"
  works).
- "I bought lamps" (no count) becomes "1 lamps" after the price question, instead of asking how many.
- Corrections with another currency ("12 pounds total") or "tomorrow" get the general "I kept the
  draft unchanged" instead of the specific reason.
- The microphone button's visible text ("Listening…") isn't part of its accessible name ("Pause
  microphone"), so a voice-control user saying "tap Listening" fails (WCAG 2.5.3).
- Any speech playback error, such as being interrupted by another app, says "No local English voice
  available".
- For the record: a spoken percentage fee is a percentage of the sale total, not of shipping charged
  to the buyer. The reply says so ("10% of the $60.00 sale total is $6.00"), so nothing is hidden.

### SP-051 — Voice conversation on phones: the window jumps back and hides the item picker
- **Found:** 2026-12-26, Claude Code's review of PR #22 (`4bdb23e`), iPhone 13 profile, beta build, stand-in speech.
- **Where:** `src/pages/voice/ConversationDialog.tsx`: the new layout effect that keeps the latest
  reply above the pinned draft scrolls the dialog body every time `history`, `audio.interim` or
  **`audio.phase`** changes, and whenever the body resizes.
- **Repro:** two items named "brass lamp" (SKUs BL-1 and BL-2). Say "I sold 2 brass lamps for 60 total"
  ("Which SKU did you sell? Choose it below…"). Start the microphone, scroll down to "Confirm inventory
  item", tap it. Tapping pauses the microphone, so the phase changes; the body jumps back to the top and
  the focused picker ends up under the footer (picker 579–623 px, reply box at 503). The same happens
  when listening times out after 15 s. On `d4a1126` (live) the picker stays where it was (330–374 px).
- **Not a data risk:** saying the SKU works, and Review shows the values. It makes the choice the reply
  asks for hard to make on a phone.
- **Suggested fix:** reveal the newest reply only when an exchange or interim words are added, not on
  a phase change; and don't move the body while focus is inside it (outside the transcript). Also on
  both builds: right after "Choose it below", the picker is below the footer.

### SP-052 — Voice conversation: "two total" as an answer to "How many did you sell?" changes the price
- **Found:** 2026-12-26, Claude Code's review of PR #22; the same on `d4a1126` (live).
- **Repro:** 6 lamps in stock. "I sold ten lamps for 100 total" → "Only 6 available. How many did you
  sell?" → "two total" → the reply repeats "Only 6 available. How many did you sell?", but the sale total
  is now $2.00 → "2" → "Selling 2 for $2.00 total would give you $18.00 loss." "2 total" and "two each"
  ($20.00 total) do the same. The reply that applies the change doesn't mention it.
- **Not saved:** the next reply, the draft card and the Review form show $2.00; nothing is saved
  without Review.
- **Suggested fix:** while the count question is open, ask "2 items or $2.00?" (the existing number
  clarification) for "N total" or "N each" without a currency, and say what changed whenever a price
  changes ("I changed the total to $2.00. Only 6 available…").
- For the record (S4): "I bought the boots for 40" gives "I have 1 boots"; the new plural check counts
  "the" as a quantity.

### SP-062 — Continuity: a quote of drafts alone was refused
- **Found:** 2026-12-28, Claude Code's review of ChatGPT's continuity browser side (`1b98f33`) merged
  with the gateway's side (`dda4b3d`) on `claude/ai-next`. Never deployed; continuity is off everywhere.
- **Repro:** in a call, StockPilot makes a draft and its spoken reply is cut off; end the call, type
  a question, choose Include. The browser sends a quote with the draft and no exchange (nothing
  completed to quote). The gateway asked for 1 to 6 pairs, so it answered 400 and the question failed.
- **Root cause:** the gateway's "Built as" rule (mine) was stricter than the contract text, which
  sets no minimum. A quote of drafts alone is meaningful: it's the only way the chat learns the
  card's id.
- **Fix:** `2bfe381`: pairs may be empty when there's a draft; an empty quote is still refused.
  Shared examples and a request test in `worker/test/gateway-continuity.test.ts`.
- **Regression test:** `e2e/continuity.spec.ts`, "a call whose spoken reply was cut off still hands its
  draft to the typed chat" (fails with the old rule put back).

### SP-063 — Continuity: the browser's quote text differs from the contract
- **Found:** 2026-12-28, same review, by running `src/ai/assistant/quote.ts` against
  `worker/test/fixtures/quote-vectors.json`.
- **What:** the browser writes "typed in chat" and "saved demo chat" where the contract and the
  gateway write "typed in the chat" and "from a saved demo chat". In a call the browser's text is
  what OpenAI receives (the gateway formats chat quotes itself). It also accepts control characters
  in quoted text, which the gateway refuses, so such a quote would fail the next question.
- **Fix:** `9191b3f` on `claude/ai-next`, committed there at Cowork's request so ChatGPT didn't fix
  it separately: the two wordings, the gateway's control-character rule, and a test that runs every
  shared example (`src/ai/assistant/quote.test.ts`).

### SP-065 — Owner AI test: cache writes charged as plain input
- **Found:** 2026-12-28 by Cowork, from stage chat's usage: OpenAI reported 2,917 of 31,347 input
  tokens written to the prompt cache.
- **What:** OpenAI bills input written to the cache at 1.25 times the input price ($0.125 a million
  on `gpt-6-luna`, 30-minute writes, the default). The gateway's cost code had no cache-write price:
  - the ledger charged written tokens as plain input, about 73 micros under for that night;
  - each hold priced every input token at the plain rate, so a call whose input was all written to
    the cache could cost more than it held. That would be recorded as an overrun, not refused.
- **Fix:** `0b93fac`:
  - the cache-write price for both models;
  - each input token charged at exactly one rate (cached, written or plain);
  - chat and attachment holds price input at the highest of those rates;
  - log lines carry cached, cache-write and reasoning tokens.
- **Regression tests:** `worker/test/gateway-cost.test.ts`: a hold covers a call whose input is all
  written to the cache; written tokens are charged at the write price, never twice; a malformed
  write count is read as the dearest case.

### SP-066 — Ask: restock order put a low item before an out-of-stock one
- **Found:** 2026-12-28 by Cowork, in stage chat: "What should I restock first?" named Lavender
  first, then said Cedar & Sage was already out and might be most urgent.
- **Cause:** the restock tool listed Cedar & Sage first only because its shortfall below the alert
  level happened to be larger, and nothing told the model to keep that order. It ranked by sales
  pace instead (Lavender sells fastest).
- **Fix:** `b53cf8d`:
  - out-of-stock items come first by rule, then the furthest below the alert level. This also
    applies to the dashboard's Running low list.
  - the tool numbers each item's priority and says sales pace is context only, so voice and text
    give the same order.
- **Regression tests:** `src/insights/insights.test.ts` (fails without the rule) and
  `src/ai/assistant/session.test.ts`.

### SP-064 — Restore drill: a restored screen read before its photos loaded
- **Found:** 2026-12-28, one flaky run (passed on retry) in the full suite on `claude/ai-next`.
- **Cause:** the restored browser reads photos from IndexedDB after the first paint and shows each
  item's initial until then; the original browser has them in memory. Under load `/inventory` was
  read with "B" and "R" in place of two thumbnails. Not lost data: the same test checks each photo's
  pixels.
- **Fix:** `0f7adb9`: each restored screen is read once it shows the original's text, or after 10 s,
  so a real difference still fails with the full diff. 16 desktop and 8 phone runs with 4 workers,
  no retries: all passed. The same test is on the beta line; carry the fix there with the next
  beta candidate.

### SP-053 — Voice conversation on phones: two small visibility gaps
- **Found:** 2026-12-27, Claude Code's review of PR #22 at `f2c84b9`, iPhone 13 profile, beta build.
- **Keyboard:** with focus in the reply box, shrinking the window from 664 to 380 px (what a keyboard
  does where it resizes the page) leaves the newest reply below the visible area until the next reply
  arrives. `f2c84b9` removed the resize observer along with the jump fixed as SP-051. The pinned draft
  and the reply box stay visible, and the next reply is shown. Safari on iPhone normally lays the keyboard
  over the page instead, so check it on a real phone (the voice retest covers it).
- **Picker:** right after "Which SKU did you sell? Choose it below or say its SKU", the "Confirm inventory
  item" picker is below the footer (already so on `d4a1126`). Saying the SKU works.
- **Fix suggestion:** re-reveal the newest reply on a resize only while focus is in the reply box or
  nowhere in the dialog; bring the picker into view when the reply asks to choose.

### SP-047 to SP-052 — ChatGPT’s notes on the fixes (PR #22, live as `f2c84b9`)

#### SP-047 — Transcript identity
Claude Code found that using list positions as keys in `d4a1126` rewrote all eight nodes
when a ninth arrived. Each exchange now gets its own ID before the state update.
The browser test tracks the seven retained DOM nodes and the single addition.
Screen reader behavior still needs device confirmation.

#### SP-048 — Competing speech
The app and a screen reader can both speak a reply, and announcements may reach the
microphone. Keep this open separately from SP-047. Test speaker playback and microphone
reopening with real VoiceOver before outside testing. See the device checklist.

#### SP-049 — Draft visibility
After several exchanges on a phone, the scrolling body could show a hypothetical sale
and hide the purchase being reviewed. The footer now shows the real quantity, item
and total. The latest reply is brought into view above it. The phone tests check both
the visible amount and the values passed to Review.

#### SP-050 — Conversation context and messages
Previously “I bought lamps” assumed one, and “make it two” prompted for a price even
when the app had asked how many. The conversation now handles those count prompts
explicitly. It also explains rejected currencies and future dates. The microphone's
accessible name includes its visible listening label, and interrupted playback gets a
different message from a missing local voice. See `src/domain/conversation.test.ts`
and `e2e/conversation.spec.ts`.

Cowork found a retry regression in `df9dc44`. After “Only 6 available”, an invalid
answer such as “$2” cleared the quantity question, leaving a valid “2” stuck in
the rejection path. The question now stays active until the stock check succeeds.
Fee and price confirmations take precedence. Unit and browser tests cover the retry.

#### SP-051 — Inventory picker jumps on phones
Claude Code reproduced this on `4bdb23e` with two brass lamps. Focusing the
picker paused audio and revealed the transcript again. The layout effect now
runs on new turns or interim words and respects focus in the dialog body.
The SP-051 browser test covers microphone pause and resizing with focus.

#### SP-052 — Unexpected repricing during a quantity prompt
With six lamps, enter ten sold for $100 total and answer “two total”. The price
parser used to change the total to $2. The count prompt now requires an explicit
choice and retains the price basis. The stock warning includes the current total.
See the SP-052 cases in `conversation.test.ts` and `conversation.spec.ts`.
