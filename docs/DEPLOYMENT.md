# Deployment: production gate and the private beta site

_For the owner. Status: prepared, **nothing applied or deployed**. Everything below that needs your
own login is in "What needs you". Claude never deploys, merges, spends money or contacts testers
without your explicit go-ahead._

## What needs you

These need your own accounts, so Claude can't do them. Each lists the time it takes and the
cost.

| # | Action | Where | Time | Cost |
| --- | --- | --- | --- | --- |
| 1 | **Turn on the production deploy gate** (required reviewer on `github-pages`) | GitHub → Settings → Environments | 2 min | Free |
| 2 | Create a Cloudflare account (if you don't have one) | dash.cloudflare.com | 5 min | Free |
| 3 | Create the Pages project `stockpilot-beta` (Direct Upload, no Git connection) | Cloudflare → Workers & Pages | 3 min | Free |
| 4 | Create an API token that can only deploy Pages | Cloudflare → My Profile → API Tokens | 3 min | Free |
| 5 | Create the GitHub `beta` environment, with you as required reviewer and the two Cloudflare secrets | GitHub → Settings → Environments | 5 min | Free |
| 6 | Put the beta behind Cloudflare Access (only invited emails get in) | Cloudflare → Zero Trust | 10 min | Free up to 50 users (see note) |
| 7 | Create the feedback forms (script provided: `docs/beta/FEEDBACK_FORM.md`), open them when the beta starts, and give Claude the tester link | Google Forms | 5 min | Free |
| 8 | Say "go" for the first beta deploy, then for inviting testers | here | — | — |

Note on 6: Cloudflare's Zero Trust **Free** plan is $0 for teams under 50 users. Signing up may ask
for a payment method; you can stop there if you'd rather not add one. In that case, use the
fallback in "Access without Zero Trust" below.

## 1. Production deploy gate (approved; you apply it)

Every push to the default branch `claude/stockpilot-prototype` deploys to GitHub Pages
(`.github/workflows/deploy-pages.yml`). The job already runs in the `github-pages` environment,
so a required reviewer there makes every deploy **wait for your approval**: merging and going live
become two separate decisions.

**In the browser (recommended):**
1. GitHub → **Luis3377/StockPilot → Settings → Environments → `github-pages`**.
2. Tick **Required reviewers**, add **Luis3377**, then **Save protection rules**.
3. Under **Deployment branches and tags**, choose **Selected branches and tags** and add
   `claude/stockpilot-prototype` (only the default branch may deploy).
4. Optional: tick **Prevent self-review** only if someone else will approve. If you approve
   your own deploys, leave it off.

**Or from your own computer**, signed in to `gh` as Luis3377 (Claude's session can't change
repository settings):

```bash
gh api -X PUT repos/Luis3377/StockPilot/environments/github-pages --input - <<'JSON'
{ "reviewers": [{ "type": "User", "id": 77822864 }],
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
```

```bash
gh api -X POST repos/Luis3377/StockPilot/environments/github-pages/deployment-branch-policies -f name='claude/stockpilot-prototype' -f type=branch
```

**Check it worked:** Settings → Environments → `github-pages` shows "1 reviewer". The next deploy
(after you authorize merging) shows **Waiting for review** in the Actions tab until you click
**Review deployments → Approve and deploy**. You can turn this off again at any time.

The branch also changes `deploy-pages.yml` to deploy only from the default branch. Before, a
branch named `main` would have deployed too. That change takes effect when the stack is merged.

## 2. The private beta site (recommended hosting)

**Recommendation: Cloudflare Pages + Cloudflare Access.** The site lives at
`https://stockpilot-beta.pages.dev`, and only email addresses you list can open it, with a
one-time code sent to their email.

| | Cloudflare Pages + Access (recommended) | Netlify | Vercel | Second GitHub Pages site |
| --- | --- | --- | --- | --- |
| Restrict to invited people | Yes, free (Access, under 50 users) | Password protection needs Pro ($19/member/month) | Password protection is a paid add-on | No (public) |
| Own hostname, own storage | Yes (`*.pages.dev`) | Yes | Yes | Yes |
| Cost for 5–10 testers | **$0** | $19+/month | $20+/month | $0, but public |
| Fits what we have | Same company as the AI Worker; deploys with the pinned `wrangler` | New account and tooling | New account and tooling | Easy, but anyone with the link gets in |

Why it meets your requirements:
- **Separate hostname, separate storage:** browsers keep IndexedDB per site, so
  `stockpilot-beta.pages.dev` can never see or touch data on `luis3377.github.io`, and the other
  way round. Production stays exactly as it is.
- **Access-restricted:** Cloudflare Access sits in front of every page and file. Testers sign in
  with a code emailed to them; nobody else gets past the sign-in page.
- **No paid AI:** the beta build refuses to build with the AI scanner on.

### Estimated operating costs (5–10 testers, 3–6 weeks)

| Item | Monthly cost |
| --- | --- |
| Cloudflare Pages (static hosting; requests and bandwidth aren't charged on the free plan; a monthly deploy allowance in the hundreds, we'd use a handful) | $0 |
| Cloudflare Access (Zero Trust Free, under 50 users) | $0 |
| GitHub Actions (public repository) | $0 |
| Google Forms (feedback) | $0 |
| AI scanner | $0 (off) |
| Optional custom domain (e.g. `beta.yourdomain.com`) | about $10–15 a **year**, only if you want one |
| **Total** | **$0** |

Free-plan limits that matter here: 20,000 files per site (StockPilot has about 50), 25 MiB per file,
and Access logs kept for 24 hours. None of them is close.

## 3. One-time beta setup (your accounts)

1. **Cloudflare account:** sign up at dash.cloudflare.com (free).
2. **Pages project:** Workers & Pages → Create → Pages → **Upload assets** → name it
   **`stockpilot-beta`** → upload any small folder to create it (the first real deploy replaces it).
   Note the **Account ID** (right-hand side of the Workers & Pages overview).
3. **API token:** My Profile → API Tokens → Create Token → **Custom token** → permission
   **Account → Cloudflare Pages → Edit**, account resources: your account only. Copy the token
   once.
4. **GitHub `beta` environment:** GitHub → Settings → Environments → **New environment** → `beta`:
   - Required reviewers: **Luis3377**. Deployment branches: **Selected** → add `beta`.
   - Environment secrets: `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID`.
   - Repository variable (Settings → Secrets and variables → Actions → Variables):
     `BETA_FEEDBACK_URL` = your form's tester link ("What needs you" item 7; `docs/beta/FEEDBACK_FORM.md`). Optional: without it, the app shows no
     feedback link.
5. **Cloudflare Access** (Zero Trust → choose the Free plan):
   - Settings → Authentication: make sure **One-time PIN** is enabled (testers get a code by email).
   - Access → Applications → Add → **Self-hosted**, domain **`stockpilot-beta.pages.dev`**.
     Policy "Testers": Action **Allow**, Include **Emails** = your address to start; add testers'
     addresses just before you invite them (edit this policy to add or remove someone later).
     Session duration: **1 month**, so testers aren't asked for a code every day.
   - Add a **second** self-hosted application for **`*.stockpilot-beta.pages.dev`** with the
     same policy, so preview addresses are protected too. Cloudflare's "Known issues" page
     for Pages notes that its built-in Pages access setting covers previews only.
   - **Check:** in a private window, `https://stockpilot-beta.pages.dev` must show the Cloudflare
     sign-in page, not StockPilot. From a terminal, `curl -sI https://stockpilot-beta.pages.dev`
     should answer `302` with a `location` on `cloudflareaccess.com`.

### Access without Zero Trust (fallback)

If you'd rather not sign up for Zero Trust, Cloudflare Pages' own setting (Settings → General →
**Access policy**) protects only preview addresses. Tell Claude, and it will deploy the beta to a
preview address and give testers that address. That works, but each new deploy gets a new
address unless it uses the same branch alias, and every address keeps its own storage. Zero Trust
is the cleaner option.

## 4. Deploying a beta version (after you say "go")

Deploys run from GitHub (`.github/workflows/deploy-beta.yml`) and never touch production:

1. Claude runs `npm run check`, the full browser suite and the upgrade check on the commit, and
   tells you the results.
2. With your OK, Claude pushes that commit to the branch **`beta`**.
3. The workflow builds `npm run build:beta` (Beta label, feedback link, **AI refused at build time**),
   checks it, then **waits for your approval** (Actions → the run → Review deployments).
4. On approval it uploads to `stockpilot-beta.pages.dev` (the project's production branch, so
   the address never changes).
5. Open testers' copies notice the new version within 30 minutes (or when they come back to the
   tab) and offer **Reload**.

**From your own computer instead** (no GitHub setup needed, after steps 1–3 of the one-time setup):

```bash
npm ci && npm run build:beta
```

```bash
cd worker && npm ci && CLOUDFLARE_ACCOUNT_ID=<your account id> npx wrangler pages deploy ../dist-beta --project-name stockpilot-beta --branch main
```

(`wrangler` asks you to log in in the browser the first time.)

**Always deploy with `--branch main`.** Any other branch gets its own preview address. That
address is a different site with empty storage, so testers would think their records were gone.

### Rolling back the beta

Prefer fixing forward. Every version since the stack keeps every record field it knows. But a build
that predates a field drops that field on its next save, so roll back only to a build with the
same record types (any build from this branch is fine today). Never deploy the Oct 2026
production version to the beta site.

## 5. Production release (later, separate approval)

See `docs/INTEGRATION_PLAN.md` (merge order) and `docs/RELEASE_CHECKLIST.md` (go/no-go). The
gate in section 1 has to be in place first. The version guard (`docs/VERSION_GUARD.md`, on the
`claude/version-guard` branch) is the protection you asked for before production.
