# Integration plan: landing the 15 stacked PRs safely

_Status: decisions made by the owner on 2026-12-20 (see the end). #16 is open. **Nothing has been
merged or deployed**: merges and deploys each wait for the owner's explicit authorization.
Written 2026-12-20, updated 2026-12-21._

## The situation

- **Production** is the default branch `claude/stockpilot-prototype` @ `281d57b` (Oct 28, 2026).
  `.github/workflows/deploy-pages.yml` publishes it to GitHub Pages **on every push** to that
  branch (and to `main`, if one is ever created). A merge into it goes live within minutes, to
  every user.
- **The work since then** is 77 commits in 15 open PRs (#1–#15), a **strictly linear stack**,
  verified on 2026-12-20: each PR's head contains the previous one, and #1 builds directly on
  production. Then `claude/funny-mccarthy-g5cp6t` adds this effort's QA fixes on top of #15.

  ```
  claude/stockpilot-prototype (live) ← #1 fix/test-findings ← #2 feature/ai-scanner ← … ← #15 fix/tutorial-beta-readiness ← claude/funny-mccarthy-g5cp6t
  ```
- The whole stack is a **fast-forward** of production: there are no conflicts to resolve.

## Data compatibility (checked in the code)

| Direction | Result | Why |
| --- | --- | --- |
| **Upgrade** (live → new) | Safe | Same IndexedDB database (`stockpilot`, version 1), same keys (`settings`, `data:real`, `data:demo`). The new `sanitizeAppData` fills every field the old data lacks with its default. Nothing is migrated or rewritten until the user's next change. |
| **Downgrade** (new → live) | **Destroys data** | The live version's `sanitizeAppData` rebuilds data from its original six fields only. After a rollback, its first save would permanently drop lots, bid plans, sources, trips, time, payouts, closes, year-ends, planning, the ledger, and the new item and sale fields. |
| **Old tab left open** during the update | **Can destroy data** | The same thing: an old tab that saves after a new tab has added new records writes its six-field copy back. (There's no service worker, so any fresh load gets the new code.) |

**Consequences:**
1. Once the new version is live, **never roll back by redeploying the old code.** Fix forward. If
   an emergency rollback is unavoidable, deploy a build of the *new* code with the problem
   feature hidden, never `281d57b`.
2. Tell users before the update: download a backup, and close other StockPilot tabs (or reload
   them) after updating. An in-app "update available" check could do this later (see ROADMAP).
   - **Version guard (owner asked for it; built and tested on `claude/version-guard`; in the beta
     candidate `claude/beta-rc-1` since 2026-12-24; see `docs/VERSION_GUARD.md`).** The new code could open the
     database as version 2 (no data changed, only the version number). Then: (a) while an old
     tab is open, a new tab can't open the database, so the two can never run side by side;
     (b) the old code can no longer open the database at all, so a mistaken rollback fails
     safely instead of deleting records. Costs: it can't be undone; a new tab blocked by an old
     one needs its own "close your other StockPilot tabs" screen (today any open failure falls
     back to an unsaved in-memory session whose warning blames private browsing); and a
     rollback would leave users unable to open their data until it's fixed forward. Worth it if
     the live site has real users who might keep a tab open across the update; not needed for a
     separate beta site.
3. Before going live, run the **upgrade test** in "Pre-flight" below on real old data.

## Recommended approach: land the stack top-down, gate the single deploy

### Step 0: pre-flight (Claude, no approval needed)
- Full e2e suite green on the final branch, both projects (`QA_RESULTS.md`).
- **Upgrade test:** `scripts/upgrade-check/run.sh` builds `281d57b`, saves realistic data with
  that version's own code, then opens the new build on the same origin and browser profile.
  **Passed on 2026-12-20:** all 1,072 fields of 29 items, 33 sales, an adjustment and a count are
  identical, nothing is rewritten until the user's first change, everything survives that change,
  and an old backup file restores identically. Rerun it on the final branch before going live.
- `npm audit` clean for production dependencies; dev advisories patched (SP-004).

### Step 1: gate production deploys (owner, a settings change, reversible; **approved**)

Exact steps, and the API call if you prefer: `docs/DEPLOYMENT.md` section 1. The default-branch
workflow also no longer lists a `main` branch, so only `claude/stockpilot-prototype` can deploy
(that change reaches production only with the merges in Step 3–4).

GitHub → **Settings → Environments → `github-pages` → Required reviewers** → add yourself. From
then on, every deploy (including the one triggered by a merge) **waits for your approval** in
the Actions tab. Merging and going live become two separate decisions. No code changes needed,
and it can be turned off again afterwards. (Required reviewers are available on free plans for
public repositories; this one is public.)

(Alternative: change `deploy-pages.yml` to run on `workflow_dispatch` only. That's a code change
that has to land on the default branch first, and it's easier to forget it's there.)

### Step 2: one more PR for this effort's fixes (**done: opened**)
**#16: `claude/funny-mccarthy-g5cp6t` → `fix/tutorial-beta-readiness`**
(https://github.com/Luis3377/StockPilot/pull/16): QA fixes, error recovery, beta tools, docs. CI
runs on every push. Not merged.

**Where the beta candidate fits:** `claude/beta-rc-1` = #16's branch + `claude/beta-rc-prep`
(doc corrections, SP-016) + `claude/version-guard`. It goes on top of #16 as the next step(s), so
the top-down merge picks it up before anything goes live. The beta deploys from it after your
"go". `claude/beta-rc-prep` and `claude/beta-rc-1` were pushed on 2026-12-24 with your OK; PRs only
when you say so.

### Step 3: merge top-down (no deploys happen)
Merge **#16 into #15's branch, then #15 into #14's, … down to #2 into #1's branch.** None of
these merges touches the default branch, so **nothing is deployed** and every PR is recorded as
merged. Use **"Create a merge commit"** (never squash or rebase: that rewrites the commits the
next PR is built on and turns the stack into conflicts). CI runs on each push.

### Step 4: merge #1 into production (one deploy, held for approval)
#1 now contains everything. Its CI must pass. Merge it ("Create a merge commit"). With Step 1 in
place, the deploy waits for your approval: **approve it when you're ready to go live** (e.g.
after telling users to back up).

### Step 5: after going live
- Smoke test on the live site: existing data present and unchanged, add an item, record a sale,
  download a backup, open the Learning Center, switch modes. Phone and desktop.
- Watch for reports for a few days. Fix forward on a `claude/…` branch, through a PR, with the
  same gate.
- Delete the merged feature branches (optional; GitHub offers this per PR).

### Why not the alternatives

| Option | Problem |
| --- | --- |
| Merge bottom-up (#1, then #2, …) | Each merge into production deploys: 15 intermediate versions go live, some of them with features half-integrated. |
| One integration PR from the top branch into production, then close #1–#14 | Works and deploys once, but #2–#15 show as "closed, not merged", which loses the review trail. |
| Squash-merge anything | Rewrites history the stack depends on; the remaining PRs conflict. |

## Beta testers before (or instead of) going live

**Decided: B, a separate, access-restricted beta site** on Cloudflare Pages behind Cloudflare
Access, at its own address with its own browser storage. Production stays unchanged. Setup,
costs ($0) and deploys: `docs/DEPLOYMENT.md`. The beta deploys from a `beta` branch (built from
#16's branch) through its own workflow, with an approval step like production's.

GitHub Pages serves one site per repository, so a beta on the current site *is* production. The
options that were considered:

| Option | Cost | Notes |
| --- | --- | --- |
| **A. Testers use the live site after Step 4** | Free | Simplest. Everyone gets the new version; the beta is "everyone + 5–10 people giving feedback". |
| **B. A separate beta site** (a second repository's Pages, or Cloudflare/Netlify free tier) | Free tier, needs an account/repo | Production stays on the prototype until the beta ends. **Data doesn't move between sites** (browser storage is per site): testers start fresh or use backup + Restore. |
| C. Testers run it locally | Free | Too technical for most testers. |

**Recommendation:** B if you want to see real-tester feedback before your current users get the
update; A if the current live audience is small or is the beta group. Either way, Steps 0–1
apply before anything goes live.

## Owner decisions (2026-12-20)

1. **Gate deploys:** approved. You apply it (`docs/DEPLOYMENT.md` section 1): it needs your login.
2. **Beta hosting:** B, a separate access-restricted beta site (Cloudflare Pages + Access).
3. **#16:** opened. **The top-down merges (Step 3) still wait for your explicit authorization**,
   as does any deploy.
4. **When to go live:** later, after the beta (`docs/RELEASE_CHECKLIST.md` part D).
5. **Version guard:** wanted before the production release. Built and tested in isolation on
   `claude/version-guard` with disposable data. **2026-12-24: included in the beta candidate**;
   merging it into production is part of the release authorization.
