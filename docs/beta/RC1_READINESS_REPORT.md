# Beta release candidate 1: readiness report

_2026-12-24. For Luis. Prepared from the Dec 24 infrastructure handoff, under the owner's
authorization for local development and pre-deployment preparation. **Nothing was pushed,
merged, deployed or published; no account setting was changed; no credential was created; no
tester was contacted; nothing was spent.** Afterwards, on Luis's OK, `claude/beta-rc-prep` and
`claude/beta-rc-1` were pushed (CI only, no deploy)._

## The candidate

| | |
| --- | --- |
| Branch | `claude/beta-rc-1` (pushed 2026-12-24) |
| **Tested commit** | **`6d1e91b`**: every check below ran on exactly this commit |
| Then | `3119ff3`: the deploy workflow checks the Cloudflare project's address and production branch before uploading (+ docs). The app's code is byte-for-byte the same as `6d1e91b` (`git diff 6d1e91b 3119ff3` touches only `.github/workflows/deploy-beta.yml` and Markdown) |
| `8c3925b` | Records these results (Markdown only). Unit tests, the beta build and the paid-AI refusal were rerun on `3119ff3` (467/467, OK, 10/10). **GitHub CI on `8c3925b`: all 4 jobs passed** |
| `f807c2c` (merged) | SP-017 test fix (see below): test file and `BUG_TRACKER.md` only |
| **Release candidate** | **The tip of `claude/beta-rc-1`** (hash in the session's final report). Every commit after `6d1e91b` changes only tests, the deploy workflow's pre-upload check, or Markdown: `git diff --name-only 6d1e91b claude/beta-rc-1` lists nothing else. A local tag `beta-rc-1` → `8c3925b` couldn't be pushed (the session's Git proxy refuses tags) |
| Contents | working branch `9140858` (= PR #16) + `claude/beta-rc-prep` (`b0a5b31` SP-016 fix, `6b8905c` doc corrections, Cowork handoff, placeholder) + version guard (`926da14`) |
| Not included | Nothing from production that isn't already in the stack; no `beta` branch exists |

Git history was verified before integrating: the branch tips match the handoff and `origin`; the
stack is linear from production `281d57b` through #15 `a9bade8` to `9140858`; the version guard
lacked only `9140858`, which changed nothing but `BUG_TRACKER.md`.

## Verification (all on `6d1e91b`)

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | **Pass**: 467/467 |
| `npm run test:worker` | **Pass**: 88/88 (no AI service called) |
| `npm run test:e2e` (full browser suite, desktop + iPhone 13, `CI=1`) | **Pass**: 399 passed, 0 failed, 0 flaky (11 skipped by design), 16.8 min |
| `scripts/upgrade-check/run.sh` | **Pass**: data saved by the live release opens unchanged (1,072 fields), after a change and from an old backup |
| `scripts/version-guard-check/run.sh` | **Pass**: 14/14 against the real Oct 2026 build |
| `npm run build:beta` | **Pass**: builds, writes `version.json`, contains no AI address |
| Beta build refuses paid AI (`scripts/beta-ai-guard-check/run.sh`) | **Pass**: 10/10 real builds refused, however the AI address is supplied |
| Deploy workflow's pre-upload check (`3119ff3`) | **Pass** offline with a stubbed `curl` (no Cloudflare call): goes ahead for `stockpilot-beta.pages.dev` + `main`; stops before uploading for another branch or a suffixed address |

## Defects found and fixed

- **SP-016 (S2):** a beta-mode build could turn on paid AI if `VITE_CHANNEL` was overridden in the
  environment. Never deployed. Fixed in `b0a5b31` (any beta build now refuses an AI address, a
  relabelled channel and test hooks), with 6 unit tests and the 10-build check, which also runs in
  CI. No other app defects were found; the full browser suite had no failures (see above).
- **SP-017 (S4, test only):** after pushing, GitHub CI on `claude/beta-rc-prep` failed one
  accessibility check on iPhone 13: the demo-mode sweep checked the dark Overview while its
  period buttons were still fading from the light theme. Reproduced with a throwaway test (fading
  at check time in 4 of 5 runs). The app's dark colours pass once settled. Fixed in the test
  (`f807c2c`: wait for the theme to apply, let fades finish before each check), then stress-tested:
  20/20 on iPhone 13, and the whole sweep file on both projects.

## Documentation corrections (all seven from the handoff)

1. The Cloudflare account already exists (`docs/DEPLOYMENT.md`, "What needs you").
2. Zero Trust Free requires payment details, with no charge (verified in Cloudflare's setup docs).
3. Access on the main address uses Cloudflare's documented flow: enable the Pages access policy,
   remove the wildcard, enable it again, confirm two applications (verified in Cloudflare's known
   issues page).
4. The "Access without Zero Trust" fallback is removed: the Pages setting creates Access
   applications too, so there's no way around Zero Trust for the main address.
5. The `github-pages` branch restriction is already in place; only the required reviewer is
   missing (and the optional API call now preserves the restriction).
6. The release checklist checks the sign-in on a **placeholder page before the first real
   deploy** (A11 before A14).
7. "What stays off" now says the existing scanner Worker is still live and enabled, though the beta
   never calls it.

Also found while checking the docs:
- New Zero Trust organizations **no longer get the one-time PIN** automatically, so the setup adds
  it. Without it, testers couldn't sign in.
- Cloudflare **doesn't show or change the production branch** of a Direct Upload project in the
  dashboard. The workflow uploads with `--branch main`; if the branch were different, the first
  deploy would land on a preview address. The workflow now checks it first (`3119ff3`), and
  `docs/DEPLOYMENT.md` has Cloudflare's one-call fix.

## Infrastructure handoff for Cowork

`docs/beta/COWORK_INFRA_HANDOFF.md`: seven phases in a fixed order, with every step tagged as
Cowork's or as needing your sign-in, payment details, credentials or approval. The main address,
a preview address, an unknown address and a direct file path are all checked in a private window
on the placeholder (`docs/beta/placeholder/`, also in the handoff's appendix) **before** any API
token exists. It ends with a report template that contains no secrets or emails.

## What you need to do before you can test the beta

1. ~~Authorize pushing the candidate branches~~: done 2026-12-24.
2. Run the Cowork handoff. Your parts: approve each phase; sign in; enter Zero Trust payment
   details ($0); receive the Access code; create the API token and paste it and the account ID
   into GitHub.
3. Give Claude Code Cowork's report, then say **"go"** for the first beta deploy. Claude reruns
   the checks, has the `beta` environment confirmed in the browser, pushes `beta`, and you approve
   the run in GitHub Actions.
4. Check the main and a preview address in a private window once more (sign-in first, then
   StockPilot with the Beta badge). Then test it yourself: `docs/RELEASE_CHECKLIST.md` part B.

**Open decision:** the existing scanner Worker is live, enabled and holds an AI key, outside the
beta. It stays untouched as you decided. Switching it off for the beta period is your call; the
beta doesn't need it.
