# Proposal: an owner-only test of the AI Ask (chat and live voice), on demo records

_Prepared by Claude Code, 2026-12-27, for Cowork to put to Luis. Revision 2: four stages (closed,
chat, chat plus voice, off), the voice allowance and its cost, and Luis's steps as one short list.
**Nothing here has been uploaded.** No key exists for it, and no money is spent until Luis approves
each step below. Everything is built and rehearsed on branch `claude/ask-owner`. That is ChatGPT's
reviewed `codex/ai-integration` @ `3d45795` plus the server side (`claude/ai-core`), the Worker,
its upload workflow and a rehearsal with stand-ins for OpenAI and Cloudflare Access._

## In one paragraph

Luis alone tries the AI-powered Ask on demo records at a separate address only he can sign in to.
That covers text chat with StockPilot's tools and, at the voice stage, live voice in the same
screen. It's built like the owner voice trial he already ran:
- its own Worker and its own Luis-only Cloudflare Access sign-in;
- uploads only from a reviewed commit, through a GitHub step that only he approves;
- caps in two independent places.

**Expected cost: under $0.25 for a week of chat** (100 questions on `gpt-6-luna`), plus at most
**$0.30 a day and $0.90 a month of voice** at the voice stage. Photos and documents stay off.

## Where it runs

- A new Worker, **`stockpilot-ask-owner`** (`worker/wrangler.ask-owner.toml`,
  `worker/src/askOwner.ts`), on Luis's free `workers.dev` subdomain like `stockpilot-owner-voice`.
  - It serves the owner's AI build of the app (`vite build --mode askai`) and the gateway's
    `/api/ai/*` from one address, so one Access sign-in covers both, which also works on iPhone Safari.
  - Every page also checks the Access sign-in itself, with the same check as the gateway. Until
    Luis adds the Access settings and his address, it refuses every page.
- **Usage ledger:** the gateway's Durable Object inside that Worker. It also holds the voice cutoff,
  which ends any call whose paid minute is over. Cloudflare cost: $0.
- **Uploads:** `.github/workflows/deploy-ask-owner.yml`.
  - It runs only on a push to `claude/ask-owner-deploy`, only from the commit pinned there after review.
  - The upload waits in a GitHub environment, `ask-owner`, that only Luis approves.
  - The run's name says the stage and the app commit, so he sees what he approves.

## The four stages (each one is a separate "go" and a separate approval)

| Stage | What it uploads | Paid? |
| --- | --- | --- |
| **closed** | AI off, voice 0 minutes. Creates the Worker so Access can be turned on; every page is refused until Luis adds the Access settings | No |
| **chat** | AI chat on, voice 0 minutes | Yes: chat |
| **voice** | AI chat on, and live voice **5 minutes a day, 15 a month** (at most 5 minutes a call) | Yes: chat and voice |
| **off** | AI off again; pages stay available to Luis | No |

The same reviewed code at every stage; only the settings differ. Luis can go straight from
closed to voice if he wants voice from the start, or back to off at any time.

## How it stays apart from the beta testers

1. **Another address and sign-in.** Its own Access application with a Luis-only policy, and the
   Worker checks the sign-in again itself. The beta's tester policy is never reused.
2. **The beta doesn't change.** Nothing goes to the `beta` branch or the `stockpilot-beta` project.
   Every beta build refuses AI modes and `VITE_AI_*` settings (`scripts/beta-ai-guard-check/run.sh`,
   real builds). The production and beta builds contain no AI client, no chat history and no voice
   code (checked in the review of `3d45795`).
3. **Only his email is on the gateway's list** (`AI_OWNERS`). Anyone else who got past Access would
   still be refused (`not_allowed`), pages included.
4. **Demo records only.** The server refuses real records (`ALLOW_REAL_RECORDS="false"`) and the app
   offers AI only on demo records. The address is different, so the browser keeps this app's data
   apart from the beta's and production's: it can't see the records Luis keeps there.
5. **Its own OpenAI key**, in an OpenAI project with a hard limit. The scanner (Anthropic), the
   scanner Worker and `stockpilot-owner-voice` aren't touched.

## Luis's steps

Cowork can do the clicks in steps 2 and 4 in his browser, with his OK. The keys and every "go"
and approval are his.

1. **Say yes** to this plan and the caps below (or give his own numbers).
2. **GitHub, once.** Create the environment `ask-owner`:
   - required reviewer: himself only; deployment branches: `claude/ask-owner-deploy` only;
   - two secrets:
     - `ASK_OWNER_CLOUDFLARE_API_TOKEN`: a new Cloudflare API token with Workers Scripts: Edit and
       Account Settings: Read, expiring in 7 days;
     - `ASK_OWNER_CLOUDFLARE_ACCOUNT_ID`.
3. **"Go" for stage closed**, then approve the run. It creates the Worker, which refuses everyone,
   and generates its two internal keys, which nobody ever sees.
4. **Cloudflare, once.**
   - Turn on "Protect this Worker behind Access" for `stockpilot-ask-owner`, allowing only his email.
   - In the Worker's Variables and Secrets, add three secrets: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`
     (the new Access application's audience tag) and `AI_OWNERS` (his email).
   - Check it: signed out, the address goes to the Access sign-in; signed in, the app opens with AI off.
5. **OpenAI, once.**
   - Create a key in a project with a **hard limit of $5 a month** (prepaid, automatic recharge off).
   - Add the key as the Worker secret `OPENAI_API_KEY`.
   - Cowork checks the hard limit is on, as for the voice trial.
6. **"Go" for stage chat** (or straight to **voice**), then approve the run. This is the first paid
   use.
7. **When he's done:**
   - "go" for stage off, or `pause` (below);
   - then revoke the OpenAI key and the Cloudflare token, and delete the Worker.

Each later stage change is step 6 again: one "go" and one approval.

## The caps (Luis sets the numbers; these are proposals, already in the config)

| Where | Proposed | What it does |
| --- | --- | --- |
| Gateway, per person (Luis is the only one) | $0.50 a day, $3 a month | Refuses a question or a minute of voice that might not fit, before calling OpenAI |
| Gateway, total | $1 a day, $5 a month (code refuses above $100) | The same, for everyone together |
| Gateway, pace | 6 questions a minute, 40 requests a minute | Stops a stuck loop |
| Gateway, model | `gpt-6-luna`, low reasoning effort, 1,500 output tokens a request | The cheapest priced model |
| Gateway, voice (stage voice only) | 5 minutes a day, 15 a month, at most 5 minutes a call | Counted in 1-minute blocks; a call ends when its time is used |
| OpenAI project | **Hard limit $5 a month**, prepaid balance, automatic recharge off | An independent backstop if the gateway were wrong |
| Attachments | Not built | Off |

## Expected and worst-case cost

**Chat.** Every request reserves its worst case and settles to its real usage. The table is a
10-question chat with one tool round per question (GW-04, 20 requests; the last one sends 57,946
bytes):

| Model | Reserved in total | Largest single hold | Likely cost |
| --- | --- | --- | --- |
| `gpt-6-luna` (proposed) | $0.0844 | $0.0067 | $0.0058 to $0.0217 |
| `gpt-6.1-terra` | $0.8436 | $0.0667 | $0.0491 to $0.2164 |

A week of testing, 100 questions on luna, comes to about **$0.06 to $0.22**.

**Voice.** The gateway counts **$0.06 per minute of call time**, silence included. OpenAI charges
$0.05 per active minute; the extra cent covers the text model the call uses for StockPilot's
tools. The voice trial's one call cost $0.09.
- **Worst case: $0.30 a day and $0.90 a month** (5 and 15 minutes).
  - Add at most about 6 seconds ($0.006) when a page can't end its call (a frozen phone) and the
    server's cutoff ends it, 5 seconds after its paid minute. Those seconds count against the
    allowance, so this can happen to only the last call of a day.
  - The rehearsal measured it: one such call, $0.0060 over its minute.
- Every minute is reserved before it starts. A failed connection can use up to one minute.
- If OpenAI never confirms a call ended, the gateway charges the whole reserved time, turns voice
  off for everyone until `resume`, and keeps trying to close it.

**Together.** The per-person caps hold chat and voice together to at most **$0.50 a day and $3 a
month**. OpenAI's hard limit stops everything at $5 a month whatever happens.

## Switching it off (fastest first)

1. **Pause**, one command, from his computer:
   `node scripts/ai-admin/admin.mjs pause "stop" --url <address>`.
   - Every AI request is refused at once and any running call is ended.
   - `resume` undoes it.
2. **Revoke the OpenAI key** in OpenAI's dashboard. It's instant and works even if the Worker had a
   fault; the gateway then answers "AI unavailable" and charges nothing.
3. **Stage off**: an upload with AI switched off, approved like the others.
4. **Delete the Worker** in Cloudflare when the test is over. The ledger goes with it.

Usage at any time: `node scripts/ai-admin/admin.mjs usage --url <address>`. It shows this month's
spend, held amounts, voice seconds, running calls and requests per person.

## What's built, and how it was checked (all free, nothing uploaded)

- **The Worker.**
  - `worker/src/askOwner.ts` sends `/api/ai/*` to the gateway.
  - `worker/src/askOwnerPages.ts` serves the app's files only after its own sign-in check, with:
    - a strict security policy (no inline script but the theme script, allowed by its hash);
    - the microphone and camera for this address only;
    - no referrer and no caching.
  - `worker/wrangler.ask-owner.toml` sets `workers_dev` on, preview addresses off, and every request
    through the Worker first.
  - Unit tests: `worker/test/ask-owner.test.ts`.
- **The upload workflow:** `.github/workflows/deploy-ask-owner.yml`, with stage file `ask-owner-stage`.
  - It refuses an unpinned commit, any run name but the exact one, and an environment without its
    own two secrets (so an environment GitHub created by itself can't upload).
  - For chat or voice, it also refuses a Worker missing any secret those stages need.
  - It checks the build has the AI client, has no test hooks, and has only the inline script the
    security policy allows.
  - Its steps were run locally with a stand-in for wrangler, for every stage and refusal.
- **The rehearsal:** `scripts/ask-owner-rehearsal/run.sh`, about 5 minutes, real timers.
  - It runs the exact Worker bundle wrangler would upload, in workerd, and drives it in a phone-sized
    browser.
  - The stand-ins are Access and OpenAI, the latter with a second browser page acting as its media
    server, so the call is real WebRTC.
  - It covers:
    - every stage;
    - sign-in refusals;
    - chat with tool rounds and drafts;
    - the owner script's usage, pause and resume;
    - a voice call with a renewal and a voice-made draft handed back to chat;
    - two tabs;
    - a locked phone;
    - a page that vanishes, ended by the server's cutoff alone;
    - that nothing else is ever reached.
  - **It found a fault no unit test could:** in Workers, the gateway's Access key fetch failed
    ("Illegal invocation"), so every sign-in check would have answered "not configured". Fixed, with
    a regression test.
