# Ask AI client review

The first integrated text checkpoint is `0bb3ce1` (client `b28c94d`, gateway
`d46d8ef`, contract revision 3). The shared gateway now includes the rate fix
`b9f0c3b` and [revision 5](https://github.com/Luis3377/StockPilot/blob/3baa70a/docs/ai/CONTRACT.md).
No production or private beta build enables the client. Vite mode `askai` with
the standalone Ask route is the isolated test build. Its client uses the same-origin
gateway and has no key or model configuration. Keep this build off the deployed sites.

## Free checks

With the project dependencies and Playwright Chromium installed, run from the repository root.

```sh
npm run typecheck
npm test
scripts/beta-ai-guard-check/run.sh
npx playwright test e2e/continuity.spec.ts e2e/ask-gateway.spec.ts e2e/ask-voice.spec.ts e2e/ask-ai.spec.ts e2e/ask.spec.ts e2e/conversation.spec.ts e2e/voice.spec.ts e2e/sales.spec.ts
```

Playwright builds the separate test app on localhost port 4177 and intercepts its
API routes. Unit tests inject a fake transport, including a stream split inside
a UTF-8 character. No provider, Access account or credentials are needed. The
asset test checks all emitted JS chunks against a positive control in the test build.

## Integrated client and gateway

Run `npx playwright test e2e/continuity.spec.ts e2e/ask-gateway.spec.ts` with Node 22.13+ and Chromium.
Each test serves the built Ask client on an ephemeral loopback port. A local
Access issuer supplies the test identity. The actual Worker handler runs with
in-memory SQLite and a loopback Responses endpoint. No external credentials
are read. The timeout case takes the full 60 seconds. Requests for real data
are tested by changing only a synthetic request's dataset label. GW-01 uses
the shipped limits and six questions with two tool rounds apiece in one
minute. The seventh question must stop before reaching the provider.

Use `--mode askai` alone. The server branch correctly rejects combining it
with the beta channel. The client uses the gateway's argument parser even
for a malformed tool call. On a token cutoff, only completed drafts survive.
The client requires empty state and valid usage for that round, discards partial
text and keeps the prior conversation history for the next turn.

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

## Offline reference checks

The December 27 cases in `src/ai/assistant/session.test.ts` use the demo
generator and the real app calculations. They check profit, comparisons,
rankings, stock, slow movers, restock alerts, draft corrections and unknown
sale costs. These are tool-level checks. Model interpretation and phrasing
remain untested. The two earlier server review cases at `ca24fa0` are covered
by `worker/test/gateway-ledger.test.ts` for missing duration and a voice
extension across the UTC day and year boundary.

No live AI or physical iPhone result is implied by mock tests. Luis’s separate
approval is still required for each paid call, spend, deployment, tester
access and sending real inventory to OpenAI.

## Voice inside Ask

The voice button requires the isolated build, demo mode, AI consent, a positive
voice allowance and an explicit server enable. The gateway ships with zero
voice minutes. The separate call screen requires another tap to start.

- `e2e/ask-voice.spec.ts` uses intercepted endpoints, fake media and a
  simulated data channel to exercise captions, draft tools and phone controls.
- `e2e/ask-gateway.spec.ts` uses the same fake media with real revision 5
  session, renewal and close routes and a fake Live upstream. Only these voice
  cases set test voice minutes. A 41-second simulated call spans two reserved
  blocks. The balance reflects elapsed seconds on close. An uncertain start
  reserves and charges the first block. A pending close (202) ends local audio
  and suppresses another call until a status refresh. No microphone, provider
  credentials or real billing is involved.

The owner trial's transport and completed batch loop now use the shared ToolSession.
During calls drafts are read-only. After hangup, only normal review forms save.
By default captions stay in the active conversation. See the opt-in flow below.
Interrupt silences playback and waits for new speech. Section 9 allows no
response.cancel command. Confirm actual barge-in, echo and iOS audio routing in
a separately authorized live test. When available, inbound WebRTC audio levels determine speaking state. Without levels, use
the first caption and keep Interrupt available until user speech or interruption.

## Continuity handoff · VX-02 and CH-01

The browser follows [section 12 at 925ade6](https://github.com/Luis3377/StockPilot/blob/925ade6/docs/ai/CONTRACT.md#12-proposed-revision-6-continuity-between-voice-and-text).
Both changes in that proposal work for the client. A quote sits immediately
before the relevant user message in chat history. The voice page sends a
single user message on the data channel at session start. The session POST and
the provider's instruction channel never receive browser context.

### Answers for the gateway

- Import `checkQuote(value: unknown): value is Quote`, `formatQuote(q: Quote): string`
  and `quoteBytes(q: Quote): number` from `src/ai/assistant/quote.ts`.
  The validator checks a single quote. The gateway must independently check
  placement, feature status, allowed sources and totals across the request.
- Draft IDs come from `newId()`. They are UUIDs or the fallback
  `id-<base36 timestamp>-<base36 random suffix>`. The proposed
  `[A-Za-z0-9_-]{1,64}` works. A draft ID is never authority to save.
  The local tool session checks the current card for each correction.
- Include current unsaved cards from either channel in the preview. Six
  complete exchanges within 4,096 bytes are enough to start. Clarify
  ambiguous references. Recalculate figures from tools.
- The fixture uses **2027-01-v2** as the proposed consent version. Settle
  the exact value with the gateway before integration. The client requires
  the explicit continuity flag, a 22-character user scope and fresh consent.
  Shipped configurations are unchanged. Version 1 cannot authorize a quote.

### Review and consent

The proposed additional text in the AI consent dialog reads as follows.

> With your permission, recent typed messages can go into a voice call, and completed voice captions can go with your next typed question. You can also continue a saved demo chat. We show the excerpt and unsaved draft labels and IDs before sharing. Included context can be sent again with later messages in the same chat. You can decline.
>
> OpenAI may keep what you share for up to 30 days to check for misuse. A longer period may be required by law.

Opening a thread sends nothing. Turn on AI and open Chat history. Continue
appears only with a matching demo generation, mode, currency, current consent
and user scope, and no outstanding work to discard. Older and mismatched
threads stay readable. A fresh session uses only the saved plain text.
Preview and choose Include or Don't include before sending or starting voice.
Cancel leaves the question editable. The browser rechecks server scope and
consent before sending quotes. A restore or reset changes the demo generation.
Captions, proposal objects, tool calls and signed items never go into saved
threads. Deleting the current chat or withdrawing consent drops pending context.

### Test boundary

The pinned Worker lacks the proposed section 12 route handling. For opt-in
tests only, `e2e/localGateway.ts` supplies a test scope and flag on status and
expands the browser's quote into a user message before passing it to the real
local handler. The handler enforces consent, signatures, limits and tool
rounds against a fake upstream. The tests inspect both the original envelope
and the provider input. Instructions hidden in captions remain JSON strings.

When the server lands, remove the test adapter, use its real status fields and
two test identities, and repeat these checks including gateway refusals,
reservations and count-only logging. Validate live caption completion, delegated
visibility of the voice message and billing only in a separately approved trial.
