# Owner test: what stage voice needs

For the owner-only Worker `stockpilot-ask-owner` (address and account details are kept out of the
repository) running the reviewed app `80cd568`, after stage chat. Written 2026-12-28. The stages
and caps are in `docs/ai/OWNER_TEST_PROPOSAL.md` on `claude/ask-owner`.

## What it is

Live voice in the Ask screen, for Luis only, on demo records, on top of text chat. Same app, same
Worker, same caps. Nothing else changes: real records stay off, photos and documents stay off.

## What Luis gives

1. **His own words approving live voice**, relayed exactly. He has said "Additional paid features,
   real inventory access and tester access still require my approval", and voice is a paid feature
   beyond chat. The go should name: live voice, for him only, demo records, 5 minutes a day and 15
   a month, within the existing limits ($0.50 a day and $3 a month for him; $1 and $5 overall).
2. **His approval of the run** in GitHub (the `ask-owner` environment). Nobody else approves it.

## Before the go (Cowork)

1. **Stage chat works.** A typed question is answered on demo records, the allowance moves, and
   real records are still refused.
2. **The OpenAI key can make calls.** A call is created at OpenAI's live sessions endpoint, and its
   tool rounds go to the text model (`gpt-6-luna`) through OpenAI. A key restricted to text alone
   fails at the first call: give it the same permissions as the voice trial's key. The project's
   model access must include `gpt-live-1.2`.
3. **The OpenAI project's hard limit of $5 a month is still on**, with automatic recharge off.

No new secret: stage voice needs the same six as chat, and the workflow refuses to upload without
them.

## What I do after the go

- On `claude/ask-owner-deploy`: `ask-owner-stage` becomes `voice`, committed with exactly the
  message `Ask owner stage: voice, app 80cd568`. `REVIEWED_COMMIT` stays `80cd568…`, so the app
  isn't reviewed again; the run rebuilds and checks it as for chat.
- The upload adds `AI_VOICE_DAY_MINUTES=5` and `AI_VOICE_MONTH_MINUTES=15` to the chat settings.
  The rest is the reviewed config: `gpt-live-1.2`, at most 5 minutes a call, 1-minute blocks.
- The run stops at Luis's approval; I send the link and approve nothing.

## Cost

The gateway counts **$0.06 a minute of call time**, silence included (OpenAI charges $0.05 an active
minute; the extra cent covers the tool rounds). Worst case **$0.30 a day and $0.90 a month**, plus
at most about 6 seconds when a frozen page can't end its call. Chat and voice together stay inside
his $0.50 a day and $3 a month. OpenAI's hard limit stops everything at $5 a month.

## Checks after the upload (Cowork)

1. `/status`: `features.voice` true, voice allowance 300 seconds a day and 900 a month, real records
   off.
2. One short call: the browser asks for the microphone, then captions appear. A voice-made draft
   comes back to the chat screen and can be saved or discarded. End call; the ledger shows the
   call's minute blocks.
3. Pause (`scripts/ai-admin/admin.mjs pause`) refuses AI at once and ends a running call; resume
   brings it back.
4. When he's done: a go for stage off, then revoke the OpenAI key and the Cloudflare token.

## What stage voice doesn't do: shared context between voice and text

In `80cd568` a call's draft cards come back to the chat screen, but the typed chat doesn't know what
was said in the call, and a call doesn't know the typed turns. Sharing that is continuity (contract
§12). The candidate is `claude/ai-next` (ChatGPT's browser side + the server side + the price-paid
guard). It isn't ready for a stage yet, and going live with it is a separate step:

1. ChatGPT's browser fixes from the `1b98f33` review, then a review of the resulting commit and a
   full rehearsal.
2. A new reviewed app on the deploy branch (`REVIEWED_COMMIT` changes). That is a workflow change,
   so it's its own go and its own run.
3. In that app, the Worker config sets `CONSENT_VERSION = "2027-01-v2"` (the browser requires it
   while continuity is on), and the workflow's stage passes `AI_CONTINUITY_ENABLED=true`. Neither is
   in `80cd568`.
4. Luis agrees again in the app: the new consent says quoted captions and typed turns are sent to
   OpenAI again with later messages.
5. His go in his own words for continuity. It sends what he said in a call to OpenAI a second time,
   with his typed questions.

Recommended order: stage voice on `80cd568` first (same reviewed app, one push), continuity later
as its own stage once `claude/ai-next` is reviewed and rehearsed.
