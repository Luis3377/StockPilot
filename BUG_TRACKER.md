# Bug tracker

Every confirmed defect, from discovery to verified fix. IDs are permanent (`SP-###`).

**Severity:** **S1** data loss, wrong money or a crash on a main path · **S2** a feature doesn't
work as documented or a test is unreliable · **S3** a usability, accessibility or cosmetic
problem with a workaround · **S4** minor polish.

**Status:** Open → Investigating → Fixed (commit) → Verified (retested) · or Won't fix / Needs decision.

## Summary

| ID | Title | Sev | Area | Status |
| --- | --- | --- | --- | --- |
| SP-001 | Flaky: M3 "centred New calculation" lesson test on mobile | S2 | Tests / Learning Center | Investigating |
| SP-002 | Flaky: "guided tour: getting around" headline covered on mobile | S2 | Tests / Learning Center | Investigating |
| SP-003 | Dark-mode primary buttons fail WCAG AA contrast (3.6:1) | S3 | UI / Accessibility | Open |
| SP-004 | Dev dependencies have known advisories (Vite critical; wrangler/miniflare/ws high) | S3 | Tooling / Security | Open |
| SP-005 | Bundle is 1.3 MB (369 kB gzip), README says ~155 kB; no code splitting | S3 | Performance / Docs | Open |

## Details

### SP-001 — Flaky: M3 "centred New calculation" lesson test on mobile
- **Found:** CI history. Runs 44021746109 (`60412cd`, pull_request) and 44022983850 (`ac587e4`,
  push) failed on it. Other triggers of the same commits passed.
- **Test:** `e2e/beta-readiness.spec.ts:279` [mobile].
- **Symptom:** after tapping the centred New calculation button, the lesson stays on step
  `new` (expected `resale`), with retries failing too.
- **Status:** Investigating (Phase 4).

### SP-002 — Flaky: "guided tour: getting around" headline covered on mobile
- **Found:** CI run 44022983850 (`ac587e4`, push), passed on retry ("flaky").
- **Test:** `e2e/tutorial.spec.ts:42` [mobile].
- **Symptom:** "the highlighted control (headline) should not be covered". The lesson box
  overlapped the highlighted Overview cards for > 5 s.
- **Related known issue:** `docs/TUTORIAL_BETA_READINESS.md` → "Phones and two tall cards (M2)".
- **Status:** Investigating (Phase 4).

### SP-003 — Dark-mode primary buttons fail WCAG AA contrast
- **Found:** `docs/TUTORIAL_QA_1.md` → "Not fixed". White on `#3987e5` = 3.6:1 (AA needs 4.5:1
  for normal text). Fixed inside the lesson box only.
- **Status:** Open (Phase 5).

### SP-004 — Dev dependencies have known advisories
- **Found:** `npm audit`, 2026-12-20. The production bundle has 0 advisories.
  - `vite` 8.3.5 (app + worker): GHSA-p4f5-76q4-ffq7, critical: a dev server exposed on the
    network permits remote code execution. Fixed in 8.4.4 (minor).
  - `wrangler` 4.160.0 → `miniflare` → `ws` (worker): high, including a DoS in `ws`. Fixed in
    wrangler 4.176.0 (minor).
- **Risk now:** low (dev tooling only; `vite dev` binds to localhost by default), but it should
  be patched before testers or contributors run the dev server.
- **Status:** Open (Phase 6).

### SP-005 — Bundle size and README claim
- **Found:** `npm run build`, 2026-12-20: `index-*.js` 1,302 kB (369 kB gzip). The README and
  `vite.config.ts` comment say "~155 kB (gzip)". No route-level code splitting.
- **Impact:** slower first load on phones over mobile data. The app works offline afterwards.
- **Status:** Open (Phase 6).
