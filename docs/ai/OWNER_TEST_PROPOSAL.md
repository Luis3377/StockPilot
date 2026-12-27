# Proposal: an owner-only test of the AI Ask (chat), on demo records

_Prepared by Claude Code, 2026-12-27, for Cowork to put to Luis. **Nothing here has been run.**
Nothing is deployed, no key exists for it, and no money is spent until Luis approves each step
below. Branch `claude/ai-core` (gateway @ `e500aa1`); the browser side is ChatGPT's
`codex/ai-integration`, not yet reviewed._

## In one paragraph

Luis alone tries the AI-powered Ask (text chat with StockPilot's tools) on demo records, at a
separate address that only he can sign in to. It's built exactly like the owner voice trial he
already ran: its own Worker, its own Luis-only Cloudflare Access sign-in, uploads only from a reviewed
commit through a GitHub step that only he approves, and caps in two independent places. **Expected
cost: under $0.25 for a week of normal testing** (100 questions on `gpt-6-luna`). Voice, photos and
documents stay off and would each need their own approval later.

## Where it runs

- A new Worker, **`stockpilot-ask-owner`**, on Luis's free `workers.dev` subdomain (like
  `stockpilot-owner-voice`). It serves both the owner's AI build of the app and the gateway's
  `/api/ai/*` from one address, so one Access sign-in covers both, which also works on iPhone Safari.
- Usage ledger: the gateway's Durable Object, inside that Worker (the voice trial ran one on the same
  account, so no plan change is expected; Cloudflare cost $0).
- Uploads: a workflow like `deploy-owner-voice.yml`, triggered only by a push to a dedicated branch,
  building only a commit pinned in the workflow after review, in a GitHub environment (`ask-owner`)
  that only Luis approves. Stages, as for voice: **closed** (AI off, no secrets), **on** (AI on with
  the caps below: needs his separate yes for paid use), **off**.

## How it stays apart from Monday's beta testers

1. **Another address and sign-in.** Its own Access application with a Luis-only policy. The beta's
   tester policy is never reused, so testers can't sign in.
2. **The beta doesn't change.** Nothing goes to the `beta` branch or the `stockpilot-beta` project.
   Every beta build refuses AI modes and `VITE_AI_*` settings (12 of 12 real builds checked).
3. **Only his email is on the gateway's lists** (`AI_USERS`, `AI_OWNERS`). Anyone else who got past
   Access would still be refused (`not_allowed`).
4. **Demo records only.** The server refuses real records (`ALLOW_REAL_RECORDS="false"`). Because the
   address is different, the browser keeps this app's data apart from the beta's and production's:
   it can't see the records Luis keeps there.
5. **Its own OpenAI key**, in a dedicated OpenAI project. The scanner (Anthropic), the scanner
   Worker and `stockpilot-owner-voice` (voice off, its key unused) aren't touched.

## Secrets Luis enters himself (never in the repository, which is public)

In the Worker's settings in the Cloudflare dashboard, after Access is on and checked:

| Setting | What it is |
| --- | --- |
| `OPENAI_API_KEY` | A new key in a dedicated OpenAI project, restricted to what chat needs |
| `USER_KEY_PEPPER`, `STATE_SIGNING_KEY` | Two different random values (e.g. `openssl rand -hex 32` each) |
| `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | His Access team address and the new application's audience tag |
| `AI_USERS`, `AI_OWNERS` | His email |
| `APP_ORIGIN` | The Worker's exact address, no trailing slash |

The GitHub environment holds only the upload credentials, as for the voice trial: a short-lived
Cloudflare token (Workers Scripts: Edit and Account Settings: Read) and the account ID.

## The caps (Luis sets the numbers; these are proposals)

| Where | Proposed | What it does |
| --- | --- | --- |
| Gateway, per person | $0.50 a day, $3 a month | Refuses a question that might not fit, before calling OpenAI |
| Gateway, total | $1 a day, $5 a month (code refuses above $100) | The same, for everyone together |
| Gateway, pace | 6 questions a minute, 40 requests a minute | Stops a stuck loop |
| Gateway, model | `gpt-6-luna`, low reasoning effort, 1,500 output tokens a request | The cheapest priced model |
| OpenAI project | **Hard limit $5 a month**, prepaid balance, automatic recharge off | An independent backstop if the gateway were wrong |
| Voice, attachments | Voice 0 minutes; attachments not built | Off |

Before stage **on**, Cowork checks in Luis's OpenAI account that "Enforce a hard limit" is on at the
approved amount (an alert alone doesn't stop requests), as for the voice trial.

## Expected cost (worst case reserved, likely spent)

Every request reserves its worst case and settles to its real usage. A 10-question chat, one tool
round per question (GW-04, 20 requests; the last one sends 57,946 bytes):

| Model | Reserved in total | Largest single hold | Likely cost |
| --- | --- | --- | --- |
| `gpt-6-luna` (proposed) | $0.0844 | $0.0067 | $0.0058 to $0.0217 |
| `gpt-6.1-terra` | $0.8436 | $0.0667 | $0.0491 to $0.2164 |

"Likely" runs from full prompt caching to none. Reservations settle before the next request, so the
most held at once is the largest single hold. A week of testing, 100 questions on luna: about
**$0.06 to $0.22**. With the proposed caps, the most it can cost is **$1 a day and $5 a month**, and
OpenAI's hard limit stops it at $5 too.

## Switching it off (fastest first)

1. **Pause**, one command, from his computer: `node scripts/ai-admin/admin.mjs pause "stop" --url
   <address>`. Every AI request is refused at once (voice calls would end too). `resume` undoes it.
2. **Revoke the OpenAI key** in OpenAI's dashboard: instant, and it works even if the Worker had a
   fault. The gateway then answers "AI unavailable" and charges nothing.
3. **Stage off**: an upload with AI switched off (approved like the others).
4. **Delete the Worker** in Cloudflare when the test is over (the ledger goes with it).

Usage at any time: `node scripts/ai-admin/admin.mjs usage --url <address>` (this month's spend, held
amounts, requests per person).

## Still to build first (free, mocked, before any upload)

1. ChatGPT's browser side on `codex/ai-integration`, reviewed (Cowork will send it).
2. The Worker serving the app's pages as well as `/api/ai/*` (static assets in its config), and a
   config `wrangler.ask-owner.toml` (`workers_dev = true`, no preview addresses, the caps above).
3. The upload workflow and its stage file, like the voice trial's.
4. A rehearsal with a fake OpenAI, end to end, in a browser.

## What Luis is asked to decide

1. Yes or no to this plan, and the caps (or his own numbers).
2. Later and separately, each with its own approval: the first upload (stage **closed**), turning on
   Access, entering the secrets, and stage **on** (the first paid use). Real records, voice and
   attachments are not part of this test.
