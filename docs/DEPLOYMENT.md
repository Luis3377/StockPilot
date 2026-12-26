# Deployment: production gate and the private beta site

_For the owner. Status (2026-12-25): the one-time setup (sections 1 and 3) was **done on
2026-12-24** by Claude Cowork and you (`docs/beta/COWORK_INFRA_HANDOFF.md`; findings below are
folded in). The first beta deploy (`d91e75b`, your "go" and approval) went live on 2026-12-25
(section 4); release candidate 2 (`f5261ab`, build `f5261ab-my3espgm`) replaced it the same day,
again after your "go" and approval. Production is untouched. Claude never deploys, merges, spends money, creates credentials or
contacts testers without your explicit go-ahead._

## Decisions (2026-12-24)

- A separate, access-restricted **Cloudflare Pages** beta site, `https://stockpilot-beta.pages.dev`.
- The **version guard ships in the beta candidate** (`docs/VERSION_GUARD.md`).
- **Paid AI stays off.** The beta build refuses any AI address (SP-016).
- **Production and the existing scanner Worker stay untouched.**
- **$0** operating budget.

## What needs you

In this order. Everything marked **you** needs your login, payment details, a credential or your
approval; Cowork can do the clicking around it (see the Cowork handoff).

| # | Action | Where | Who | Time | Cost |
| --- | --- | --- | --- | --- | --- |
| 1 | **Production deploy gate:** add yourself as required reviewer on `github-pages` (the branch restriction is already in place) | GitHub → Settings → Environments | you approve; Cowork can click | 2 min | $0 |
| 2 | **Zero Trust Free:** finish onboarding (Cloudflare asks for payment details even on the Free plan; nothing is charged), then add **One-time PIN** as a login method | Cloudflare → Zero Trust | **you** (payment details) | 10 min | $0 |
| 3 | Create the Pages project **`stockpilot-beta`** by uploading the **placeholder page** (`docs/beta/placeholder/`), not StockPilot | Cloudflare → Workers & Pages | Cowork, with your OK | 3 min | $0 |
| 4 | **Protect the main and preview addresses** with Access (Cloudflare's documented flow, section 3), allow only your email, and **check both in a private window** | Cloudflare → Pages project → Settings | Cowork; you receive the code | 10 min | $0 |
| 5 | Create an API token that can only deploy Pages | Cloudflare → My Profile → API Tokens | **you** (credential) | 3 min | $0 |
| 6 | Create the GitHub **`beta`** environment: you as required reviewer, `beta` branch only, the two Cloudflare secrets. **Must exist before any `beta` branch is pushed** | GitHub → Settings → Environments | Cowork creates it; **you** paste the secrets | 5 min | $0 |
| 7 | Feedback form (script provided, `docs/beta/FEEDBACK_FORM.md`) and its tester link for the secret `BETA_FEEDBACK_URL`. Can follow later | Google Forms, GitHub → Environments → `beta` | you | 5 min | $0 |
| 8 | Say **"go"** for the first beta deploy, then, after your own test, for inviting testers | here | **you** | — | — |

**Done on 2026-12-24:** items 1–6 (Cowork's report). Open: item 7 (feedback form; the script is
saved in your Google account, not run yet). Item 8: "go" for the first deploy given 2026-12-25;
inviting testers still needs your separate "go".

**Account state since 2026-12-24:** Workers Free and Zero Trust Free ("Teams Free Base"), with a
payment method on file. Cloudflare requires it for Zero Trust even on the Free plan, and the
signup **authorizes charges for usage above the free limits**. The free limit that matters here
is **50 users**: keep the beta well under it (5–10 testers plus you). No paid plan was started.

## 1. Production deploy gate (approved; you apply it)

Every push to the default branch `claude/stockpilot-prototype` deploys to GitHub Pages
(`.github/workflows/deploy-pages.yml`), today with no approval step. The job runs in the
`github-pages` environment, so a required reviewer there makes every deploy **wait for your
approval**: merging and going live become two separate decisions.

**Done 2026-12-24:** required reviewer **Luis3377**, prevent self-review off, admin bypass
**off** (your choice), deployments only from `claude/stockpilot-prototype`. The steps below are
kept for reference.

**In the browser (recommended):**
1. GitHub → **Luis3377/StockPilot → Settings → Environments → `github-pages`**.
2. Tick **Required reviewers**, add **Luis3377**, then **Save protection rules**.
3. Leave **Deployment branches and tags** as it is (it already lists only
   `claude/stockpilot-prototype`).
4. Leave **Prevent self-review** off: you approve your own deploys.
5. Optional: **Allow administrators to bypass configured protection rules** is on. That lets an
   admin (you) skip the wait when deploying. Turn it off if you want every deploy to need an
   explicit approval, with no shortcut.

**Or from your own computer**, signed in to `gh` as Luis3377 (Claude's session can't change
repository settings). The command re-sends the branch restriction, because leaving it out of this
call could reset it to "all branches":

```bash
gh api -X PUT repos/Luis3377/StockPilot/environments/github-pages --input - <<'JSON'
{ "reviewers": [{ "type": "User", "id": 77822864 }],
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
```

**Check it worked:** Settings → Environments → `github-pages` shows **1 reviewer**, and under
Deployment branches still only `claude/stockpilot-prototype`. The next production deploy (after
you authorize merging) shows **Waiting for review** in the Actions tab until you click **Review
deployments → Approve and deploy**.

The release candidate also changes `deploy-pages.yml` to deploy only from the default branch
(before, a branch named `main` would have deployed too). That takes effect when the stack is merged.

## 2. The private beta site (recommended hosting)

**Recommendation: Cloudflare Pages + Cloudflare Access.** The site lives at
`https://stockpilot-beta.pages.dev`, and only email addresses you list can open it, with a
one-time code sent to their email.

| | Cloudflare Pages + Access (recommended) | Netlify | Vercel | Second GitHub Pages site |
| --- | --- | --- | --- | --- |
| Restrict to invited people | Yes, free (Access, under 50 users; payment details on file) | Password protection needs Pro ($19/member/month) | Password protection is a paid add-on | No (public) |
| Own hostname, own storage | Yes (`*.pages.dev`) | Yes | Yes | Yes |
| Cost for 5–10 testers | **$0** | $19+/month | $20+/month | $0, but public |
| Fits what we have | Same account as the existing Worker; deploys with the pinned `wrangler` | New account and tooling | New account and tooling | Easy, but anyone with the link gets in |

Why it meets your requirements:
- **Separate hostname, separate storage:** browsers keep IndexedDB per site, so
  `stockpilot-beta.pages.dev` can never see or touch data on `luis3377.github.io`, and the other
  way round. Production stays exactly as it is.
- **Access-restricted:** Cloudflare Access sits in front of every page and file, on the main
  address and on every preview address. Testers sign in with a code emailed to them; nobody else
  gets past the sign-in page.
- **No paid AI:** every beta build refuses an AI address (`scripts/beta-ai-guard-check/run.sh`).

### Estimated operating costs (5–10 testers, 3–6 weeks)

| Item | Monthly cost |
| --- | --- |
| Cloudflare Pages (static hosting; requests and bandwidth aren't charged on the free plan; a monthly deploy allowance in the hundreds, we'd use a handful) | $0 |
| Cloudflare Access (Zero Trust Free, under 50 users; payment details required, not charged) | $0 |
| GitHub Actions (public repository) | $0 |
| Google Forms (feedback) | $0 |
| AI in the beta | $0 (refused at build time) |
| Optional custom domain (e.g. `beta.yourdomain.com`) | about $10–15 a **year**, only if you want one |
| **Total** | **$0** |

Free-plan limits that matter here: 20,000 files per site (StockPilot has about 50), 25 MiB per file,
and Access logs kept for 24 hours. None of them is close.

**Outside the beta, and left untouched by your decision:** the existing scanner Worker
(`stockpilot-scanner`) is still deployed and enabled, with its AI key set and its own monthly
budget limit. The beta never calls it. Whether it should stay on is a separate decision (it's
listed in `PROJECT_STATUS.md`). Never run `npm run deploy:preview` in `worker/`: it overwrites
that Worker.

## 3. One-time beta setup (your accounts)

The order matters: **the sign-in must protect both the main and the preview addresses, and be
checked, before StockPilot is ever uploaded.** Until then the project holds only a placeholder page.

1. **Zero Trust Free** (Cloudflare dashboard → **Zero Trust**):
   - **Team name:** signup assigns a random one; change it in Zero Trust → **Settings**. Testers
     see it in the sign-in address (`<team-name>.cloudflareaccess.com`), so use something neutral.
     It's **`stockpilot-beta`**. The name shown *on* the sign-in page is a separate setting:
     **Reusable components → Custom pages → Access login page** (it's "StockPilot Beta").
   - Choose the **Free** plan and enter payment details (required by Cloudflare even on Free; the
     signup authorizes charges only for usage above the free limits, e.g. more than 50 users).
   - **Add One-time PIN:** Zero Trust → **Integrations → Identity providers → Add new identity
     provider → One-time PIN**. New organizations only have Cloudflare-account sign-in, so without
     this, testers can't sign in.
2. **Pages project with the placeholder:** Workers & Pages → **Create** → Pages → **Upload
   assets** (Direct Upload, no Git connection) → project name **`stockpilot-beta`** → upload the
   folder `docs/beta/placeholder/` (one page saying the beta isn't open yet; the same file is in the
   appendix of `docs/beta/COWORK_INFRA_HANDOFF.md`).
   - **Check:** the project's address is exactly `stockpilot-beta.pages.dev`. If Cloudflare added a
     suffix because the name is taken, stop: the workflow and docs use that name.
   - Production branch: the workflow uploads with `--branch main`, so the project's production
     branch must be `main`. The dashboard shows it under **Settings → General** (it's `main`,
     checked 2026-12-24). The deploy workflow also reads it (and the address) from the project and
     **stops before uploading** if either is different; see "If the production branch isn't
     `main`" in section 4.
3. **Access on the main and preview addresses** (Cloudflare's documented flow:
   https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain):
   1. Pages project → **Settings → General → Preview access → Restrict previews** (older
      dashboards called it "Enable access policy"). This protects preview addresses
      (`*.stockpilot-beta.pages.dev`) only.
   2. Select **Manage** on the Access policy it created → under **Access → Applications** select the
      project → **Configure**.
   3. Under **Public hostname**, delete the wildcard (`*`) from the **Subdomain** field and
      **Save**. If it reports an error, change the **Application name** (e.g. add "main"). This
      application now protects `stockpilot-beta.pages.dev`.
   4. Back in the Pages project → **Settings → General**, select **Restrict previews** again, to
      re-protect the preview addresses.
   5. **Check:** Zero Trust → Access → Applications lists **two** applications: one for
      `stockpilot-beta.pages.dev` and one for `*.stockpilot-beta.pages.dev`.
   6. **The policy:** both applications use **one reusable policy**, "Cloudflare Pages Preview
      URLs" (Zero Trust → **Access controls → Policies**). Cloudflare created it with only the
      account owner's email, so it needed no edit. Action **Allow**, Include **Emails** = **only
      your address** for now; testers' addresses are added **once, there**, just before you invite
      them. Never add anything broader (e.g. "everyone", a whole email domain): deleting or
      loosening this policy opens **both** addresses. Each application: login method **One-time
      PIN** only, instant sign-in on; session duration **1 month**, so testers aren't asked for a
      code every day.
   7. **Check in a private window, before anything else is uploaded:**
      - `https://stockpilot-beta.pages.dev` shows the Cloudflare sign-in page, not the placeholder;
      - a preview address (the placeholder deployment's own `https://<id>.stockpilot-beta.pages.dev`
        address, from the project's Deployments list) shows the sign-in page too;
      - signing in with your email and its code then shows the placeholder.
      From a terminal (optional): `curl -sI -A stockpilot-check https://stockpilot-beta.pages.dev`
      answers `302` with a `location` on `cloudflareaccess.com` (same for the preview address).
4. **API token** (only after step 3 passes): My Profile → **API Tokens** → Create Token → **Custom
   token** → permission **Account → Cloudflare Pages → Edit**, account resources: your account
   only. Optional: an expiry date after the beta. Copy the token once, straight into step 5. Never
   paste it into chat, a file or an issue. Note the **Account ID** (Workers & Pages overview,
   right-hand side).
   - **The token made on 2026-12-24 expires on 2027-03-24.** Deploys after that fail at the
     workflow's check step. To renew: create a new token the same way, replace the
     `CLOUDFLARE_API_TOKEN` secret in the `beta` environment, then delete the old token.
5. **GitHub `beta` environment** (before any `beta` branch exists: GitHub creates a missing
   environment by itself, **without** a reviewer): Settings → Environments → **New environment** →
   `beta`:
   - Required reviewers: **Luis3377**. Prevent self-review: off.
   - Deployment branches and tags: **Selected branches and tags** → add the branch `beta`.
   - Environment secrets: `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID`.
   - Later: environment **secret** `BETA_FEEDBACK_URL` on `beta` (same page, Environment secrets →
     Add secret) = the feedback form's **tester** link. A secret, not a variable: the repository is
     public, so a variable would show in the build log, and anything given to the build lands in
     its public artifact. The build uses a stand-in; the deploy job, after your approval, puts the
     real link in (`scripts/feedback-link/insert.mjs`, which accepts only a Google Form's tester
     link and prints no link). Without it, the app shows no feedback button and the welcome note
     asks testers to reply to their invitation. Never put the link in the code, the docs or a
     commit.

## 4. Deploying a beta version (after you say "go")

Deploys run from GitHub (`.github/workflows/deploy-beta.yml`) and never touch production:

1. Claude reruns the checks on the approved commit (unit tests, full browser suite, upgrade check,
   version-guard check, beta AI refusal) and tells you the results.
2. Claude confirms that the `beta` environment exists with its reviewer and both secret names,
   without ever reading the values. Claude's session can't read environment settings through
   GitHub's API, so you (or Cowork) confirm them in the browser: Settings → Environments → `beta`.
   Once the run is waiting, the run's pending deployment also shows the environment and its
   reviewer.
3. With your OK, Claude creates the branch **`beta`** from the approved commit and pushes it.
4. The workflow's first job builds and checks the beta (Beta label, feedback link, **AI refused at
   build time**). The second job **waits for your approval** (Actions → the run → **Review
   deployments**).
5. On approval it uploads to `stockpilot-beta.pages.dev` (the project's production branch, so
   the address never changes).
6. You check in a private window that the main address and a preview address still show the
   Cloudflare sign-in, then that signing in shows StockPilot with the **Beta** badge.
7. Open testers' copies notice a new version within 30 minutes (or when they come back to the
   tab) and offer **Reload**.

**From your own computer instead** (no GitHub setup needed, after steps 1–4 of the one-time setup):

```bash
npm ci && npm run build:beta
```

```bash
cd worker && npm ci && npx wrangler pages deploy ../dist-beta --project-name stockpilot-beta --branch main
```

(`wrangler` asks you to log in in the browser the first time. `pages deploy` only uploads the
static site: it never touches the scanner Worker.)

**Always deploy with `--branch main`.** Any other branch gets its own preview address. That
address is a different site with empty storage, so testers would think their records were gone.

### If the production branch isn't `main`

The workflow's check step stops with "expected stockpilot-beta.pages.dev with production branch
main". Nothing was uploaded. Cloudflare's documented fix is one API call, made by you on your
own computer with the Pages token (never paste the token into chat):

```bash
curl --request PATCH "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects/stockpilot-beta" --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --header "Content-Type: application/json" --data '{"production_branch": "main"}'
```

(Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in your terminal first.) Then re-run the
workflow. If the address is wrong (a suffix was added), the project name was taken: decide a new
name with Claude, which updates the workflow and docs.

### Rolling back the beta

Prefer fixing forward. With the version guard in the beta, a build from before the guard can't
open the beta's records at all (testers would see an empty first-run screen), so **never roll
back to a build without the guard**, and never deploy the Oct 2026 production version to the beta
site. Any build from `claude/beta-rc-1` onwards is fine.

## 5. Production release (later, separate approval)

See `docs/INTEGRATION_PLAN.md` (merge order) and `docs/RELEASE_CHECKLIST.md` (go/no-go). The
gate in section 1 has to be in place first. The version guard (`docs/VERSION_GUARD.md`) is in the
beta candidate, so production will get the build testers used.
