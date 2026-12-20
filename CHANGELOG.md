# Changelog

All notable user-visible changes to StockPilot. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The app is versioned `0.1.0` in
`package.json`. Until a release is tagged, changes are grouped by the branch that introduced them.

## [Unreleased] — `claude/funny-mccarthy-g5cp6t` (from `fix/tutorial-beta-readiness` @ a9bade8)

### Added
- Project documentation for continued development: `CLAUDE.md`, `PROJECT_STATUS.md`,
  `ROADMAP.md`, `BUG_TRACKER.md`, `QA_RESULTS.md`, `CHANGELOG.md`.

## History of the stacked branches (open PRs #1–#15, not yet on the default branch)

The default branch (`claude/stockpilot-prototype`, deployed to GitHub Pages) is still at the
October 28, 2026 prototype. Everything below is in review as a stack of pull requests.

| PR | Branch | Summary |
| --- | --- | --- |
| #15 | `fix/tutorial-beta-readiness` | Tutorial beta readiness: financial lessons quote the page's own figures (Predicted vs. actual, Monthly Close), resume only offers lessons that can run, Escape no longer loses typing, practice writes blocked in a second tab, phone layout polish. See `docs/TUTORIAL_BETA_READINESS.md`. |
| #14 | `fix/tutorial-qa-round-1` | Tutorial QA round 1: Practice Mode data lock, one tab per lesson, interactive Max Bid and collector lessons. See `docs/TUTORIAL_QA_1.md`. |
| #13 | `feature/interactive-tutorial` | Learning Center and guided, hands-on lessons (17), practice dataset, `?` help icons. See `docs/LEARNING_CENTER.md`. |
| #12 | `fix/manual-beta-review-1` | First consolidated fix round from manual beta testing. See `docs/BETA_FIXES_1.md`. |
| #11 | `feature/tax-reserve-planning` | Tax set-aside and financial planning (reserves, set-aside ledger, obligations). See `docs/FINANCIAL_PLANNING.md`. |
| #10 | `feature/year-end-rollforward` | Year-end inventory roll-forward and accountant-ready summary. See `docs/YEAR_END.md`. |
| #9 | `feature/monthly-close` | Monthly Close checklist, inventory ledger and roll-forward, Controller's Report. See `docs/MONTHLY_CLOSE.md`. |
| #8 | `feature/profit-by-source` | Profit by source, sourcing trips, time tracking and profit per logged hour. See `docs/PROFIT_BY_SOURCE.md`. |
| #7 | `feature/predicted-vs-actual` | Predicted vs. actual for bulk lots, performance history, suggested adjustments. See `docs/PREDICTED_VS_ACTUAL.md`. |
| #6 | `feature/max-bid-calculator` | Max Bid Calculator with scenarios, saved plans, "I bought this lot". See `docs/MAX_BID.md`. |
| #5 | `feature/explainable-ai` | Assistant answers that show their calculation and records; optional AI rewording. See `docs/EXPLAINABLE_AI.md`. |
| #4 | `feature/payout-reconciliation` | eBay payout reconciliation from Transaction and Payout reports. See `docs/PAYOUT_RECONCILIATION.md`. |
| #3 | `feature/bulk-lots` | Bulk lot cost splitting, cent-exact, with lot page and audited edits. See `docs/BULK_LOTS.md`. |
| #2 | `feature/ai-scanner` | AI Inventory Scanner (private beta, off by default) plus trust and usability fixes. See `docs/AI_SCANNER.md`. |
| #1 | `fix/test-findings` | 12 fixes from testing the deployed prototype. |

## [0.1.0] — 2026-10-28 — `claude/stockpilot-prototype` (live on GitHub Pages)

- First public-pilot prototype: onboarding with three modes, Overview dashboards, inventory with
  photos, sales and profit, Count Check, CSV import/export, JSON backup/restore, demo data,
  rule-based Smart Insights, light/dark themes, phone layout, automatic Pages deployment.
