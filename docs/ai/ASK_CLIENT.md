# Ask AI client review

Phase B starts from `12e628e`. The protocol reference is
[Claude Code’s draft v1, revision 3](https://github.com/Luis3377/StockPilot/blob/d46d8ef/docs/ai/CONTRACT.md).
No production or private beta build enables the client. Vite mode `askai` with
the standalone Ask route is the isolated test build. Its client uses the same-origin
gateway and has no key or model configuration. Keep this build off the deployed sites.

## Free checks

With the project dependencies and Playwright Chromium installed, run from the repository root.

```sh
npm run typecheck
npm test
scripts/beta-ai-guard-check/run.sh
npx playwright test e2e/ask-ai.spec.ts e2e/ask.spec.ts e2e/conversation.spec.ts e2e/voice.spec.ts e2e/sales.spec.ts
```

Playwright builds the separate test app on localhost port 4177 and intercepts its
API routes. Unit tests inject a fake transport, including a stream split inside
a UTF-8 character. No provider, Access account or credentials are needed. The
asset test checks all emitted JS chunks against a positive control in the test build.

## Integrated client and gateway

Run `npx playwright test e2e/ask-gateway.spec.ts` with Node 22.13+ and Chromium.
Each test serves the built Ask client on an ephemeral loopback port. A local
Access issuer supplies the test identity. The actual Worker handler runs with
in-memory SQLite and a loopback Responses endpoint. No external credentials
are read. The timeout case takes the full 60 seconds. Requests for real data
are tested by changing only a synthetic request's dataset label. GW-01 uses
the shipped limits and six questions with two tool rounds apiece in one
minute. The seventh question must stop before reaching the provider.

Use `--mode askai` alone. The server branch correctly rejects combining it
with the beta channel. The client uses the gateway's argument parser even
for a malformed tool call and accepts empty state for an incomplete reply.

## What to review

- Start in demo. Local answers remain available. Tap the **AI** switch, read the
  disclosure, then agree or keep local answers. Agreement sends no chat. Only
  an explicit Send starts a turn. To withdraw, switch AI off, reopen
  the disclosure with the same switch and choose **Withdraw consent**.
  The disclosure and version in this branch are provisional. Cowork owns the final wording.
- The gateway checks the version again for every round. Stop aborts the active
  fetch and restores the input. A failed or stopped turn publishes no partial
  drafts and is never retried automatically. A provider may still bill work
  already done. A new conversation clears the in-memory history. Switching
  datasets, replacing a dataset, changing mode, sales availability or currency
  clears the active session. Local turns never enter AI history.
- Chat history keeps a reading copy of the last 30 completed AI text exchanges
  per chat in up to 30 demo chats in this browser profile. Anyone with the
  profile can read it. It survives a reload, a new chat and withdrawal. Open
  **Chat history** to read, rename, delete or clear these copies. No voice
  captions, tool state or cards are stored there. Opening a saved chat never
  resends messages or restores proposals. Retry and suggested follow-ups
  populate the composer and require an explicit Send.
- The app allows AI chat only for demo. The transport independently rejects
  real records even if status allows them. Closing a lesson still precedes Ask.
  No raw records, notes, photos or database exports are serialized by the tools.
  The messages a person types and selected tool results including names and
  amounts are shared when AI is used.
- Ask for two purchases, then correct just one. Every line has a different
  draft ID. A review moves one card into the ordinary form. Cancelling that
  form discards it. Existing records open the edit form with suggested values.
  Past sale costs require a separate opt-in when correcting an item cost.
  Stale or insufficient stock blocks review. Only the ordinary forms save.

## Contract notes for phase A and voice

Import `tools`, `validArguments(name, parsed)` and `parseArguments(raw)` from
`src/ai/assistant/tools.ts`. All object keys are required. Use null for absent
optional values, including unchanged fields in a change. Checks specific to
the selected record, date, available stock or price basis run in the browser.

- Supply a period for realized profit, revenue and selling expenses. Use null for
  present inventory, projections and all-time spend. Comparisons use a minus b
  in cents from the same calculations used by Insights. StockPilot’s month-close
  change calculation assumes consecutive months and profit.
- `find_items` keeps the same `query` and `limit` schema. It searches names,
  SKUs and categories, accepts `*` and counts before limiting rows. On a miss,
  use `retry_hint` and categories to clarify the question. Up to five
  partial suggestions are separate from stock counts.
  `get_item` includes up to five recent sales for targeting an edit.
- `propose_purchase` accepts up to 20 lines. Use one price basis per line
  or sale. `propose_change` identifies a draft by the returned draft ID or a
  saved item or sale by its lookup ID. No tool commits a change.
- Disclose costs listed in a sale draft’s `assumed_zero` or ask for them.
  An explicit zero is known. Explain any `stock_warnings` by draft ID.
  Earlier drafts have priority. A correction or discard recalculates which
  later drafts can enter review without changing stock.
- `ToolSession.run(name, raw)` adapts the owner voice contract and demo
  pattern from `cca26b3`. The stream uses the completed-batch and duplicate
  checks from the voice event flow. Voice can supply the same runner with
  its own transport. The separate owner demo ledger, confirmation method,
  live connection and trial credentials are excluded.
- The client displays only `text.delta` and echoes signed `state.items` in
  order, unchanged. It matches every `tool_call` against the wrapped call
  before dispatching any. Invalid arguments receive an error output.
  The server verifies signatures. The next request reuses the turn ID and
  answers the entire batch. Only complete older exchanges are trimmed.

## Server review at ca24fa0

The identity and ledger suites passed offline. This snapshot did not yet
include HTTP chat handling or the provider stream. Check both against this
client with a fake upstream before any live test. The reservation formula in
the draft uses half the byte count as a token estimate. Confirm a conservative
upper bound including the full instructions, schema and message overhead
before relying on it as a spending limit.

Two additional in-memory SQLite cases for Claude Code before phase C:

1. Reserve 15 voice seconds. Finish with a reported cost but omit
   `usedSeconds`. The ledger charges zero seconds. Treat missing duration
   consistently with unknown duration, reserving explicit zero for a
   confirmed unused call.
2. Reserve a block at 23:59:45 UTC on December 31. Extend it by 15 seconds
   at 00:00:01 UTC on January 1. The new day shows zero usage because the
   extension still uses the original period. Close and reserve again at the
   boundary or account for the extension in the new day and month.

No live AI or physical iPhone result is implied by mock tests. Luis’s separate
approval is still required for each paid call, spend, deployment, tester
access and sending real inventory to OpenAI.

## Voice inside Ask

The [section 9 contract](https://github.com/Luis3377/StockPilot/blob/ba77c5d/docs/ai/CONTRACT.md)
is newer than the pinned server. The voice button requires the isolated build,
demo mode, AI consent, a positive voice allowance and an explicit server enable.
The pinned gateway leaves it hidden. The separate call screen requires another
tap to start. Run `npx playwright test e2e/ask-voice.spec.ts` with fake media,
a simulated data channel and intercepted session, renewal and close responses.
No voice endpoint, real microphone or trial pass is used in the tests.

The owner trial's transport and completed batch loop now use the shared ToolSession.
During calls drafts are read-only. After hangup, only normal review forms save.
Captions are display-only in the active conversation and never enter text requests.
Interrupt silences playback and waits for new speech. Section 9 allows no
response.cancel command. Confirm actual barge-in, echo and iOS audio routing in
a separately authorized live test. Listening and speaking indicators follow
transcript activity. They are approximate during pauses between spoken phrases.
