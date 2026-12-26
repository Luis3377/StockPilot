# StockPilot beta: infrastructure setup handoff for Claude Cowork

> **Completed on 2026-12-24** by Claude Cowork and Luis; every check passed. The report and the
> verified settings are in `PROJECT_STATUS.md` and `QA_RESULTS.md` (2026-12-25). The steps below
> are corrected with what Cowork found while doing them (marked "Found 2026-12-24"); keep them for
> rebuilding the setup or adding a second beta site.

_Written 2026-12-24 by Claude Code, after Cowork's read-only investigation of the same day.
For Claude Cowork, working in Luis's browser, and for Luis. Don't repeat that investigation:
recheck only what a step depends on._

## Goal

Make `https://stockpilot-beta.pages.dev` exist, **behind a Cloudflare Access sign-in on the main
address and on every preview address**, with only a placeholder page on it. Then set up the GitHub
side so that Claude Code can deploy StockPilot there later, only after Luis says "go" and approves
the run. **You never upload StockPilot itself.**

Production (`https://luis3377.github.io/StockPilot/`) and the existing scanner Worker stay exactly
as they are.

## Who does what

| Tag | Meaning |
| --- | --- |
| **[COWORK]** | You can do it in the browser, with Luis signed in, once he has said this setup may go ahead |
| **[LUIS-AUTH]** | Luis signs in or completes a verification himself |
| **[LUIS-PAY]** | Payment details: Luis enters them himself. You never see or type card data |
| **[LUIS-CRED]** | A credential is created or pasted: Luis does it himself, straight from where it's shown to where it's stored |
| **[LUIS-OK]** | Needs Luis's explicit approval in the conversation before you click |
| **[CHECK]** | A verification that must pass before you continue |
| **[STOP]** | Stop and report to Luis; don't work around it |

## Hard rules (never cross these)

- **Never upload StockPilot, push to GitHub, create a `beta` branch, run or re-run a workflow,
  merge anything, or approve a deployment.** Claude Code deploys later, after Luis's "go"; Luis
  approves.
- **Don't touch production:** no change to GitHub Pages settings except adding the required
  reviewer (Phase 1). Don't edit the `github-pages` environment's branch list.
- **Don't touch the scanner Worker** (`stockpilot-scanner` in Workers & Pages): don't open its
  settings, variables, secrets, triggers or deployments. Don't create, delete or edit any Worker.
- **No spending.** Zero Trust **Free** plan only. Don't start a trial of a paid plan, buy a
  domain, or add any other paid product. If a screen wants to charge money, [STOP].
- **No credentials through you.** Don't copy, read aloud, screenshot, save or paste an API token or
  secret value. Don't take screenshots while a token is on screen. The Cloudflare account ID is
  not a password, but treat it the same way: Luis copies it.
- **No AI.** Don't open the Anthropic console or create keys.
- **The repository is public.** Don't create issues, comments or files there.
- **No tester contact.** Only Luis's own email address goes in the Access policies for now.
- If anything looks different from this document (a setting already changed, an unexpected
  project, a charge), [STOP] and report what you see.

## Before you start

- [LUIS-OK] Luis confirms in the conversation that this setup may go ahead.
- [LUIS-AUTH] Luis is signed in, in the browser you control, to **GitHub as Luis3377** and to the
  **Cloudflare account** that holds `stockpilot-scanner`.
- The **placeholder folder**: a folder named `stockpilot-beta-placeholder` containing one file,
  `index.html`, with exactly the content in the appendix at the end of this document (the same
  file is `docs/beta/placeholder/index.html` in the release candidate). Create it on Luis's
  computer if he doesn't have it. Upload only that folder.

State found on 2026-12-24, which the steps below assume:
- GitHub: only the `github-pages` environment; it's limited to `claude/stockpilot-prototype`;
  required reviewers **off**; no secrets or variables; no `beta` branch.
- Cloudflare: Workers Free plan, no payment method, no Pages projects, no API tokens, Zero Trust
  never set up, one Worker (`stockpilot-scanner`).

## Order of operations

Do the phases in this order. **Phase 4 must pass before Phases 5 and 6**: the sign-in is proven on
the placeholder before any credential exists that could upload anything.

### Phase 1. GitHub production deploy gate

1. [COWORK] github.com/Luis3377/StockPilot → **Settings → Environments → `github-pages`**.
2. [CHECK] "Deployment branches and tags" lists only `claude/stockpilot-prototype`. If not, [STOP].
3. [LUIS-OK] [COWORK] Tick **Required reviewers**, add **Luis3377**, **Save protection rules**.
   Leave **Prevent self-review** off. Leave the branch list as it is.
4. Ask Luis whether to turn off **Allow administrators to bypass configured protection rules**
   (optional; with it off, even an admin must approve every production deploy). Change it only
   if he says so.
5. [CHECK] The environment page shows **1 required reviewer: Luis3377** and the same single branch.

### Phase 2. Zero Trust Free and the one-time PIN

1. [COWORK] Cloudflare dashboard → **Zero Trust**.
2. [LUIS-OK] [COWORK] Team name (Found 2026-12-24: signup assigns a random name; change it in
   Zero Trust → **Settings**. The name shown on the sign-in page is separate: **Reusable
   components → Custom pages → Access login page**, set to "StockPilot Beta"): suggest
   **`stockpilot-beta`** (testers will see
   `<team-name>.cloudflareaccess.com` in the sign-in address, so no personal name). If it's taken,
   ask Luis for another neutral name.
3. [COWORK] Choose the **Free** plan. [CHECK] The screen shows **$0** / Free, up to 50 users.
4. [LUIS-PAY] Cloudflare requires payment details even on the Free plan (Found 2026-12-24: the
   signup authorizes charges for usage above the free limits; the free limit is 50 users). Hand
   over to Luis to enter them. If anything shows a non-zero charge, [STOP].
5. [COWORK] Zero Trust → **Integrations → Identity providers** → **Add new identity provider** →
   **One-time PIN**. (New organizations only have Cloudflare-account sign-in; without the PIN,
   testers can't sign in.)
6. [CHECK] The identity providers list shows **One-time PIN**.

### Phase 3. Pages project with the placeholder page

1. [LUIS-OK] [COWORK] **Workers & Pages → Create → Pages → Upload assets** (Direct Upload; do
   **not** connect Git).
2. [COWORK] Project name **`stockpilot-beta`** → create → upload the folder `stockpilot-beta-placeholder`
   → **Deploy**.
3. [CHECK] The project's address is exactly **`stockpilot-beta.pages.dev`**. If Cloudflare added a
   suffix (name taken), [STOP]: the deploy workflow and docs use that exact name.
4. [CHECK] Production branch (Found 2026-12-24: the dashboard does show it for Direct Upload
   projects, under **Settings → General**): it must be **`main`**. The deploy workflow also reads it
   before uploading and stops if it isn't.
5. Note the placeholder deployment's own preview address from the **Deployments** list
   (`https://<id>.stockpilot-beta.pages.dev`). You'll test it in Phase 4.

At this moment the placeholder is public. That's expected: it says only "The private beta isn't
open yet". Go straight on to Phase 4.

### Phase 4. Access on the main address and every preview address

This is Cloudflare's documented flow
(https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain).
On its own, the Pages setting protects **only preview addresses**: steps 3–4 add the main address.

1. [COWORK] Pages project **`stockpilot-beta`** → **Settings → General → Preview access →
   Restrict previews** (Found 2026-12-24: the new name of "Enable access policy").
2. [COWORK] Select **Manage** on the Access policy it created. In Zero Trust → **Access**
   (newer menus: **Access controls**) → **Applications**, select the project's application →
   **Configure**.
3. [COWORK] Under **Public hostname**, delete the wildcard **`*`** from the **Subdomain** field →
   **Save**. If saving fails, change the **Application name** (e.g. `stockpilot-beta main`) and
   save again. This application now protects `stockpilot-beta.pages.dev`.
4. [COWORK] Back to the Pages project → **Settings** → **General** → select **Restrict
   previews** again. This re-creates protection for `*.stockpilot-beta.pages.dev`.
5. [CHECK] Zero Trust → Applications lists **exactly two** applications for this project: one for
   **`stockpilot-beta.pages.dev`** and one for **`*.stockpilot-beta.pages.dev`**. If not, [STOP].
6. [COWORK] For **each** of the two applications (Found 2026-12-24: both use **one reusable
   policy**, "Cloudflare Pages Preview URLs", in Zero Trust → Access controls → Policies. Cloudflare
   created it with only the account owner's email, so it needed no edit. Testers are added there,
   once; deleting or loosening it affects both addresses):
   - **Policy:** Action **Allow**; Include **Emails** = **Luis's email address only** (Luis tells
     you or types it). Remove any broader rule (everyone, an email domain, "any Cloudflare
     account member" beyond Luis). Don't write the address anywhere else.
   - **Login methods:** **One-time PIN** (if offered, select only One-time PIN and turn on
     **Instant Auth**, so testers aren't shown a choice of sign-in methods).
   - **Session duration:** **1 month**.
   - Save.
7. [CHECK] **In a new private/incognito window** (no Cloudflare session):

   | Address | Expected |
   | --- | --- |
   | `https://stockpilot-beta.pages.dev` | Cloudflare Access sign-in page, **not** the placeholder |
   | The placeholder's preview address from Phase 3 (`https://<id>.stockpilot-beta.pages.dev`) | Cloudflare Access sign-in page |
   | `https://check-123.stockpilot-beta.pages.dev` (an address that doesn't exist) | Cloudflare Access sign-in page (it must never reveal anything) |
   | `https://stockpilot-beta.pages.dev/index.html` | Cloudflare Access sign-in page |

   [LUIS-AUTH] Then sign in at the main address with Luis's email: Luis receives the code and
   enters it. Expected: the placeholder page. Repeat for the preview address.

   If **any** address shows the placeholder without a sign-in, [STOP]: don't continue to Phase 5.

8. Optional, for Luis on his own computer: `curl -sI -A stockpilot-check https://stockpilot-beta.pages.dev`
   should answer `302` with a `location` on `cloudflareaccess.com`; same for the preview address.

### Phase 5. Cloudflare API token (only after Phase 4 passed)

1. [COWORK] Open **My Profile → API Tokens → Create Token → Create Custom Token**.
2. [COWORK] Pre-fill, but don't create:
   - Token name: `stockpilot-beta-pages-deploy`
   - Permissions: **Account → Cloudflare Pages → Edit**. Nothing else.
   - Account resources: **Include → this account only**.
   - Client IP filtering: none (GitHub's runners change addresses).
   - TTL: optional end date after the beta (ask Luis).
3. [LUIS-CRED] Luis reviews the summary, presses **Create Token**, and keeps the token page open
   for Phase 6. **You don't look at, copy or screenshot the token.**
4. [LUIS-CRED] Luis copies the **Account ID** himself (Workers & Pages overview, right-hand side)
   for Phase 6.

### Phase 6. GitHub `beta` environment (before any `beta` branch exists)

GitHub creates a missing environment by itself, **without** a reviewer, when a workflow first uses
it. So it must exist, with its reviewer, before Claude Code ever pushes a `beta` branch.

1. [CHECK] github.com/Luis3377/StockPilot → branches: there's **no `beta` branch**. If there is,
   [STOP].
2. [LUIS-OK] [COWORK] **Settings → Environments → New environment** → name **`beta`** → Configure.
3. [COWORK] **Required reviewers:** Luis3377. **Prevent self-review:** off.
4. [COWORK] **Deployment branches and tags:** **Selected branches and tags** → add rule → branch
   **`beta`**.
5. [COWORK] **Save protection rules**.
6. [LUIS-CRED] Under **Environment secrets → Add environment secret**, Luis adds:
   - `CLOUDFLARE_API_TOKEN` = the token from Phase 5;
   - `CLOUDFLARE_ACCOUNT_ID` = the account ID.

   Environment secrets, not repository secrets. You only type the **names** if Luis asks you to;
   Luis pastes the **values**.
7. [LUIS-CRED] Luis closes the Cloudflare token page. The token can't be shown again; if it's lost,
   he deletes it and creates a new one.
8. [CHECK] The `beta` environment page shows: **1 required reviewer: Luis3377**; branch rule
   **`beta`** only; secrets **`CLOUDFLARE_API_TOKEN`** and **`CLOUDFLARE_ACCOUNT_ID`** listed
   (values are never shown).

### Phase 7. Feedback form link (can wait)

1. Luis creates the forms with `docs/beta/create-feedback-form.gs` (`docs/beta/FEEDBACK_FORM.md`).
   They start closed to responses; he opens them when testers are invited.
2. [LUIS-OK] [COWORK] Settings → Environments → `beta` → Environment secrets → Add secret
   `BETA_FEEDBACK_URL` = the feedback form's **tester** link. A **secret**, not a variable, so the link
   never appears in the public build log or artifact (`docs/DEPLOYMENT.md`, section 3 step 5). Never
   in a file, message or commit. _Done 2026-12-26 by Cowork, with Luis's OK._
3. Before inviting testers: publish and open both forms, then check **Send feedback** on the live beta
   (`docs/RELEASE_CHECKLIST.md`, B4a).

## What Luis does himself (summary)

| Step | Why only Luis |
| --- | --- |
| Approve each phase before it starts | Account and settings changes need his OK |
| Sign in to GitHub and Cloudflare; receive and enter Access codes | Authentication |
| Zero Trust payment details | Payment information |
| Create the API token; copy the token and account ID into GitHub | Credentials |
| Say "go" to Claude Code for the first deploy; approve the run in GitHub Actions | Deployment approval |
| Add testers' emails, and invite them | Tester contact |

## Report back (paste into the Claude Code session; no secrets, no emails)

```text
Phase 1  github-pages: required reviewer Luis3377 = yes/no; branch list unchanged = yes/no; admin bypass = on/off
Phase 2  Zero Trust Free = yes/no; team name = <name>; One-time PIN listed = yes/no; any charge = none/<describe>
Phase 3  Pages project address = stockpilot-beta.pages.dev yes/no; production branch shown = <name>/not shown; only the placeholder uploaded = yes/no
Phase 4  Access applications = <count> (<main hostname>, <wildcard hostname>); policy = one email only yes/no; login = One-time PIN yes/no; session = <duration>
         Private window, no sign-in: main = sign-in/placeholder; preview = sign-in/placeholder; nonexistent = sign-in/other; /index.html = sign-in/placeholder
         After sign-in: main shows placeholder yes/no; preview shows placeholder yes/no
Phase 5  Token created by Luis, Pages Edit only, this account only = yes/no
Phase 6  beta environment = yes/no; reviewer Luis3377 = yes/no; branch rule beta only = yes/no; secret names present = yes/no; beta branch exists = no
Phase 7  BETA_FEEDBACK_URL set = yes/later
Anything unexpected: <describe or "none">
```

## After this handoff

Luis gives Claude Code the report and, when he's ready, the **"go"** for the first deploy. Claude
Code then reruns all checks on the approved commit, has Luis (or Cowork) confirm the `beta`
environment in the browser (its session can't read environment settings through GitHub's API),
creates and pushes `beta`, and Luis approves the run in Actions. Afterwards, the Phase 4 private-
window checks are repeated on the real StockPilot (`docs/RELEASE_CHECKLIST.md`, A15).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No **Restrict previews** (formerly "Enable access policy") in the Pages settings | Zero Trust isn't set up yet: finish Phase 2 |
| Saving the application without `*` fails | Change the application name, save again (Cloudflare's documented workaround) |
| Only one Access application after step 4 | Repeat Phase 4 step 4 once. If it's still one, [STOP] |
| The code email doesn't arrive | Check spam; confirm One-time PIN is a login method of that application; confirm the email is in the policy |
| The private window shows the placeholder | [STOP]. Don't continue. Report which address |
| A screen asks for a paid plan or shows a charge | [STOP] |
| `stockpilot-beta` name taken | [STOP]. Luis decides a new name; Claude Code updates the workflow and docs |
| Later, the deploy stops with "expected … production branch main" | Not for you: Luis fixes it with one API call (`docs/DEPLOYMENT.md`, section 4) |
| A `beta` environment already exists | Check it has the reviewer and `beta`-only branch rule; if it was auto-created without them, add them and report it |

## Appendix: the placeholder page (`index.html`)

No scripts, no external files, nothing personal. It's replaced by StockPilot at the first real
deploy.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>StockPilot beta</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.5 system-ui, sans-serif; color: #1f2933; background: #f5f5f4; }
      main { max-width: 28rem; padding: 2rem; text-align: center; }
      h1 { font-size: 1.4rem; margin: 0 0 0.5rem; }
    </style>
  </head>
  <body>
    <main>
      <h1>StockPilot beta</h1>
      <p>The private beta isn’t open yet. If you were invited, you’ll get an email when it is.</p>
      <!-- Placeholder used to check the sign-in before StockPilot is uploaded (docs/beta/COWORK_INFRA_HANDOFF.md). -->
    </main>
  </body>
</html>
```
