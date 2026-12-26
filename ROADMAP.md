# Roadmap to commercial release

_Phase 9 rewrite, 2026-12-20; statuses updated 2026-12-25. Progress lives in `PROJECT_STATUS.md`; defects in
`BUG_TRACKER.md`. Anything marked **(owner)** is a product, money or permission decision._

StockPilot today: a feature-rich, local-first web app (inventory, cent-exact profit, bulk lots,
Max Bid, Predicted vs. actual, profit by source, eBay payouts, Monthly Close, Year-End,
Financial Planning, an explainable assistant, a 17-lesson Learning Center), with 735 unit tests and
~470 browser tests. Its gaps before people pay for it are **distribution, data safety beyond one
browser, and a business model**, not features.

### Private beta addition · 2026-12-26

Validate optional voice entry against manual entry on the same purchase and sale. Compare time,
corrections and whether testers can check the numbers before saving. Test speech availability on
a real phone separately from the paid photo scanner.

## Stage 1: Release candidate (now → private beta). Engineering only, ~1–2 weeks

Goal: what's in the 15 PRs, verified and safe to put in front of testers.

| # | Item | Why | Status |
| --- | --- | --- | --- |
| 1.1 | QA of every lesson and screen in every mode; fix what it finds | Trust | **Done** (SP-003, -006, -007, -010, -013, -014) |
| 1.2 | Error screens instead of a blank page | Resilience | **Done** (SP-008) |
| 1.3 | Richer demo data (lots, Max Bid, sources, planning) | First-run value | **Done** (SP-009) |
| 1.4 | Upgrade test: Oct 28 data opens unchanged in the new version | Data safety | **Done** (`scripts/upgrade-check/run.sh`) |
| 1.5 | Patch dev-dependency advisories (Vite 8.4.4, wrangler 4.176) | Security hygiene | **Done**: `npm audit` 0 in app and worker |
| 1.6 | Route-level code splitting | Phone performance | **Done**: first load 369 → ~265 kB gzip. Measured on a throttled phone: first screen ~0.6 s on fast 4G, ~6.8 s on slow 3G; further splitting judged not worth it (`QA_RESULTS.md`) |
| 1.7 | Confirm the two historical flaky tests are fixed (stress run) | Reliable CI | **Done**: SP-001 verified; SP-002 was a real bug, fixed; both 40/40 |
| 1.8 | Land the stack (`docs/INTEGRATION_PLAN.md`): deploy gate, top-down merges, one gated deploy | Ship | Gate approved and prepared (**owner** applies it); PR #16 open; merges and deploy wait for **(owner)** authorization |
| 1.9 | Version guard: the Oct 2026 release can never save over newer records | Data safety | **In the beta candidate** `claude/beta-rc-1` (decided 2026-12-24; `docs/VERSION_GUARD.md`); production with the release **(owner)** |
| 1.10 | Backups read back before they count; restores confirmed; "Check a backup file"; save-error recovery | Data safety | **Done** |
| 1.11 | Every beta build refuses paid AI, however it's configured (SP-016) | Cost safety | **Done** (`scripts/beta-ai-guard-check/run.sh`, in CI) |
| 1.12 | First beta deployed and tested independently (Cowork, 2026-12-25) | Ship | **Done**: `d91e75b` live behind the sign-in; QA found SP-018 to SP-027 |
| 1.13 | Release candidate 2: the QA's defects and polish, plus the same root causes elsewhere (SP-018 to SP-033), time zones in CI, the beta build tested at 320–430 px in all modes | Money, dates, data integrity | **Deployed** 2026-12-25 (`f5261ab-my3espgm`, owner's "go" and approval); the Cowork retest (Parts 1–7) next |
| 1.14 | Accept European number formats (`12,50` = 12.50) for EUR/GBP users | International | Not started: RC2 refuses them with a clear message, which is safe. A **(owner)** product decision |
| 1.15 | Release candidate 3: the RC2 retest's findings (SP-034 to SP-036), its smaller notes and the same causes elsewhere (SP-037 to SP-040) | Forms, dates, reliability | **Ready** on `claude/beta-rc-3`; deploy waits for the owner's "go" |

## Stage 2: Private beta (5–10 testers, ~3 weeks)

Plan: `docs/BETA_PLAN.md`; testers get `docs/BETA_TESTER_GUIDE.md`.

| # | Item | Notes |
| --- | --- | --- |
| 2.1 | Hosting | **Decided**: separate beta site (Cloudflare Pages + Access, $0). Prepared: `docs/DEPLOYMENT.md`; **(owner)** sets up the accounts |
| 2.2 | Feedback channel | **Decided**: private form. Prepared: `docs/beta/FEEDBACK_FORM.md` + script; **(owner)** creates and opens it |
| 2.3 | "Copy diagnostics" in Settings and on error screens (no record contents) | **Done** |
| 2.4 | "A new version is available, reload" notice, plus a warning when two versions are open in two tabs | **Done**. The Oct 2026 release itself is covered by the version guard (1.9) |
| 2.5 | Backup reminders tuned from what testers do (how many back up unprompted?) | Data safety |
| 2.6 | Fix S1/S2 findings within days; batch S3/S4 | Triage rules in the beta plan |

**Exit criteria:** no open S1/S2; at least 5 testers matched one month's profit with their own
records; no data loss reported; at least 3 say they'd keep using it.

## Stage 3: Public launch, still local-first (free), ~1–2 months

Can launch without accounts if positioned honestly ("your data stays on your device").

| # | Item | Notes |
| --- | --- | --- |
| 3.1 | Offline support (service worker) and an installable app on Android and desktop | It doesn't open offline today |
| 3.2 | Privacy policy and terms (simple: no data collected), a support contact | **(owner)**, legal text |
| 3.3 | Accessibility audit on real iPhone and Android with screen readers | Automated axe checks are clean; manual checks remain |
| 3.4 | Error reporting that sends nothing without consent (e.g. the diagnostics from 2.3, by email) | Privacy-preserving |
| 3.5 | More marketplace reports (Poshmark, Mercari, Etsy, Shopify) for payouts | Most requested by resellers (to confirm in the beta) |
| 3.6 | A custom domain | **(owner)**, small cost |

## Stage 4: Commercial, with accounts and sync (~3–6 months; major architecture: **(owner)** approval)

Detailed checklist: `docs/PRODUCTION_READINESS.md`. In order:

1. **Business model** **(owner)**: e.g. free local app, paid plan for sync + AI scanner +
   multi-device; or a one-time purchase. Validate pricing with beta answers (Stage 2 wrap-up).
2. **Accounts** with a managed auth provider (passkeys / magic link, Sign in with Apple/Google).
3. **Cloud storage + sync**: a cloud `StorageAdapter` behind the existing `AppStore`, IndexedDB as
   the offline cache, server-side validation mirroring `sanitize.ts` and the domain actions,
   conflict handling. The **first sign-in uploads the local dataset only with explicit consent**
   (no automatic migration).
4. **Payments** through a payment provider (never store card data).
5. **AI scanner and AI explanations** behind accounts and plan limits instead of invite codes; cost
   monitoring; the privacy policy covers photos sent to the AI provider (`docs/AI_SCANNER.md`).
6. **Operations:** backups with tested restores, monitoring, rate limits, CSP/HSTS, dependency and
   secret scanning in CI.
7. **Business workspaces** with roles (multi-user), if small businesses ask for it.

## Principles that don't change

Cent-exact money; realized and projected never merged; the AI never calculates; nothing changes
silently; no automatic migration of user data; plain-English copy; accessible on a 320 px phone.
