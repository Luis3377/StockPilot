# QA results

What was tested, how, and the outcome. Newest first. Defects found are filed in `BUG_TRACKER.md`.

Environment for automated runs (cloud session): Linux, 4 CPUs, Node 22.23, Playwright 1.63,
Chromium 1243. Projects: `desktop` (1366×900) and `mobile` (iPhone 13 profile on Chromium, touch).

## 2026-12-20 — Baseline at a9bade8 (session 1)

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | ✅ Pass |
| Unit tests | `npm test` | ✅ 438/438 (38 files) |
| Build | `npm run build` | ✅ Pass. One JS chunk 1,302 kB (369 kB gzip), over the 600 kB warning limit (SP-005) |
| Worker tests | `npm run test:worker` | ✅ 88/88 (8 files) |
| Dependency audit | `npm audit` | ⚠️ Production: 0. Dev: Vite critical, wrangler/miniflare/ws high (SP-004) |
| Browser suite | `CI=1 npx playwright test --trace off` | _Running…_ |

### CI history review (GitHub Actions, 58 runs)
- Final commits of every PR branch pass CI.
- **Intermittent failures** (same commit passed on another trigger): `beta-readiness.spec.ts:279`
  M3 [mobile] (runs 44021746109, 44022983850) and `tutorial.spec.ts:42` [mobile] (run
  44022983850, flaky). Filed as SP-001 and SP-002.
- Other historic e2e failures (payouts, sourcing, scanner, assistant, insights) were on
  intermediate commits and were fixed before each branch's final commit. They don't recur at a9bade8.
