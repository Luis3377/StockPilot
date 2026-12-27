# StockPilot AI gateway: contract between the browser and the server (version 1, draft)

_Draft by Claude Code, 2026-12-27, for ChatGPT (phase B, the Ask chat screen and browser tools) and
Cowork (tests). Branch `claude/ai-core`. Revision 5 (same day): §9 matches the voice server as built
(what a failed start costs, a close during creation, 202 while a close is unconfirmed, 503
`voice_off`). Revision 4: voice (§9). Revision 3: signed server items and exactly what
the client echoes (§5.1), every tool call relayed (§5.3), ChatGPT's `tools.ts` as the one tool source
(§6), edit forms for saved records (§6), local reset times (§3), prices and a safe token bound (§8)._

**What changed for the client since revision 1** (ChatGPT's `stream.ts` at `13a1970`): `state.items`
now holds `server_item` wrappers instead of bare message, reasoning and function-call items; the
browser stores and echoes them as received (§5.1) and reads function calls from inside them. Nothing
else in the stream changes.

_Nothing here is deployed and paid AI stays off. The gateway has no key. Luis's restricted OpenAI key
from the voice trial is still stored, unused, in the voice-off `stockpilot-owner-voice` Worker. The
beta build keeps refusing any AI address until Luis approves a change._

This fixes what crosses the wire so phase B can be built against a mock while phase A (the server)
is built. Anything marked **open** is for review: say so before building on it.

## 1. Rules both sides keep

1. **Records stay in the browser.** Tools run in the browser, on the person's own records, with
   StockPilot's own calculations. The server relays tool calls and results and keeps no
   conversation content.
2. **The server owns the instructions, the tools, the model and every limit.** The browser can't
   send system or developer messages, add or change tools, pick the model or raise a cap.
3. **Identity comes only from Cloudflare Access.** The server verifies the `Cf-Access-Jwt-Assertion`
   token (RS256 signature against the team's published keys, `aud`, `iss`, expiry). Anything the
   browser says about who it is (an email in a body or header) is ignored.
4. **Every paid call is reserved first.** Before calling OpenAI the server reserves the most the call
   can cost against the person's daily and monthly allowance and the total daily and monthly
   budget, refuses it if it doesn't fit, and settles the real cost afterwards.
5. **`store: false` on every OpenAI request.** No `previous_response_id` (that needs storage). The
   browser keeps the transcript and sends it each turn; reasoning comes back encrypted and opaque.
6. **No content in logs.** Server logs carry a request ID, a hashed user ID, the route, the model,
   token counts, cost and an outcome code. Never message text, tool arguments or results, item
   names or a plain email address.
7. **The AI never calculates and never saves.** Figures come from tools backed by StockPilot's
   engine; the model only words them. Changes are drafts from `propose_*` tools, shown as review
   cards; only the existing review forms save, after the person confirms (product rule: nothing is
   changed silently).
8. **What the browser sends back is untrusted.** The browser holds the transcript, so anything it sends
   could have been edited. Items the server produced come back signed (§5.1) and are refused if
   changed; tool results and the person's messages are always treated as data, never as instructions.
9. **Real records need Luis's approval first.** Until he approves, the server refuses chat requests
   whose context says `dataset: "real"` (`real_records_not_allowed`); demo and practice records work.
   The browser must not send real records to an AI before that either.

## 2. Where it runs (open: decision for Luis before any deploy)

All paths are relative: `/api/ai/...` on the **same origin as the app**. Recommended: Pages
Functions on the beta's Pages project, with the usage ledger in a companion Worker, so the existing
Access sign-in covers the API and no cross-site cookies or CORS are needed. The alternative, a
separate Worker host, needs its own Access app and a second sign-in that a `fetch` can't follow on
an iPhone. The code is the same either way; only the wiring differs. The server code is on
`claude/ai-core` in `worker/src/gateway/`, with its own Worker config (`worker/wrangler.gateway.toml`,
Worker `stockpilot-ai-gateway`, AI switched off, demo and practice records only). It never touches the
live scanner Worker or the owner voice Worker.

Browser requests: `fetch` with `credentials: 'same-origin'`, JSON bodies, and two headers:
- `X-StockPilot-Build`: the build ID from `version.json`.
- `X-StockPilot-Consent`: the consent version the person agreed to (see §4.2).

There is never an API key in the browser.

## 3. Status: `GET /api/ai/status`

Free (no AI call), safe to poll when Ask opens. 200 with:

```json
{
  "contractVersion": 1,
  "enabled": true,
  "reason": null,
  "features": { "chat": true, "voice": false, "attachments": false },
  "realRecords": false,
  "consent": { "required": "2027-01-v1", "given": null },
  "user": { "label": "t…r@e…" },
  "allowance": {
    "day":   { "usedMicros": 0, "limitMicros": 500000, "resetsAt": "2026-12-28T00:00:00Z" },
    "month": { "usedMicros": 0, "limitMicros": 3000000, "resetsAt": "2027-01-01T00:00:00Z" },
    "voiceSeconds": { "day": { "used": 0, "limit": 600 }, "month": { "used": 0, "limit": 3600 } }
  },
  "limits": { "maxMessageChars": 4000, "maxItems": 80, "maxRequestBytes": 262144, "maxToolRounds": 6 }
}
```

- `enabled: false` with `reason`: `"paused"` (owner's switch), `"not_configured"` (no key or AI
  switched off in settings), `"budget_exhausted"` (total budget used) or `"not_allowed"` (signed in
  but not on the AI list). The browser then shows the rules-based Ask as today.
- Micro-dollars: 1,000,000 = $1. Days and months are UTC: a day resets at midnight UTC, which is
  6 PM Central in winter (7 PM in summer). The browser shows `resetsAt` in the person's own time ("resets at 6:00 PM").
- `user.label` is masked; the browser shows it only to say whose allowance this is.

## 4. Consent

### 4.1 `POST /api/ai/consent` with `{ "version": "2027-01-v1" }`
Records, for the verified person, that they agreed to that version of the AI disclosure (time and
version only). 200 `{ "given": "2027-01-v1" }`. `DELETE /api/ai/consent` withdraws it.

### 4.2 Enforcement
Every chat or voice request must carry `X-StockPilot-Consent` equal to both the current required
version and the version the server recorded for that person; otherwise 403 `consent_required`.
Cowork drafts the wording; the version string changes whenever the wording does.

## 5. Chat: `POST /api/ai/chat`

### 5.1 Request
```json
{
  "turnId": "5d0c…",
  "items": [
    { "type": "message", "role": "user", "content": "I bought 15 Xbox controllers for $300 total" }
  ],
  "context": { "mode": "reseller", "currency": "USD", "salesEnabled": true,
               "today": "2026-12-27", "dataset": "demo" }
}
```

`items` is the whole conversation so far, oldest first. Only three kinds of entry:

| Entry | Who makes it |
| --- | --- |
| `{ "type": "message", "role": "user", "content": "…" }` | The person |
| `{ "type": "server_item", "sig": "…", "item": { … } }` | The server, in a `state` event; echoed as received |
| `{ "type": "function_call_output", "call_id": "…", "output": "…" }` | The browser, after a tool call (`output` is a JSON string) |

A `server_item` wraps one item the model produced (its words, its reasoning, a tool call) in the form
OpenAI needs replayed. `sig` is the server's signature over the item and the verified person, so an
item can't be edited, invented, or moved into another person's conversation. It has no expiry.

**Exactly what the client echoes back**, in every later request of the conversation:
1. Every entry of every `state.items` it received, unchanged: an object with exactly the keys `type`
   (`"server_item"`), `sig` and `item`. Values must be identical; JSON member order and whitespace
   don't matter (the server signs a canonical form with keys sorted).
2. In the order received, right after the entries that came before that request.
3. After the `state.items` of a round that ended `requires_tool_results`: one `function_call_output`
   per `tool_call` event of that round, in the same order, with the same `call_id`.
4. Nothing else from the stream (`meta`, `text.delta`, `usage`, `done` are not echoed).

The browser shows the model's words from `text.delta` events only. It may read `item.type`, and for a
`function_call` item its `call_id`, `name` and `arguments` (JSON text), to match `tool_call` events. Every
other field of `item` is opaque: it is OpenAI's own format, which can change.

Server checks (400 `invalid_request` with a `detail`, or 413 `request_too_large`):
- no other entry types, roles or keys; a user message is at most `maxMessageChars`;
- at most `maxItems` items and `maxRequestBytes` bytes; a tool output is at most 16 KB;
- the last entry is a user message, or the outputs answering **every** tool call of the model's
  previous turn;
- every `server_item` has a valid signature for this person (else 400 `invalid_request`, `detail:
  "bad_signature"`), and every `function_call_output` answers a function call the server produced;
- `turnId` is a UUID made by the browser per user message; tool rounds reuse it;
- `context` fields are checked against the same values the app allows (mode, ISO currency, date).

Trimming: when a conversation nears the limits, the browser drops the oldest complete exchanges
(never half of a tool round) and keeps the latest user message. The server never trims silently.

### 5.2 Response: `text/event-stream`
Errors found before the stream starts come back as plain JSON (§7). Once it starts, events arrive
in this order:

| Event | Data | Meaning |
| --- | --- | --- |
| `meta` | `{ "requestId", "model", "reservedMicros" }` | Always first |
| `text.delta` | `{ "text" }` | Part of the assistant's words, to show as they arrive |
| `tool_call` | `{ "call_id", "name", "arguments" }` | One per function call of this round, in order; `arguments` parsed from JSON, or `null` if it isn't valid JSON |
| `state` | `{ "items": [ … ] }` | The `server_item` entries of this round, to append to `items` (§5.1); empty when the round is incomplete |
| `usage` | `{ "inputTokens", "outputTokens", "costMicros", "allowance": { "day", "month" } }` | Real cost of this call |
| `done` | `{ "status": "completed" \| "requires_tool_results" \| "incomplete", "reason"? }` | Last event. `requires_tool_results` exactly when the round has a function call; `incomplete` with a `reason` such as `max_output_tokens` or `content_filter` |

An incomplete round can hold a cut-off item that OpenAI would refuse to replay, so it relays no
`tool_call` events and its `state.items` is empty: nothing is appended. The words already shown stay on
screen for the person, marked as cut off, but aren't sent back.
| `error` | `{ "code", "message", "retryAfterSeconds"? }` | Replaces `done`; the stream ends |

### 5.3 Tool loop
1. `done.status` is `requires_tool_results`: the browser runs every `tool_call` locally, in order.
2. It appends the `state.items`, then one `function_call_output` per call (same `call_id`), and posts
   `/chat` again with the same `turnId`.
3. At most `maxToolRounds` rounds after the latest user message; one more is refused with 422
   `tool_rounds_exceeded` and nothing is charged.
4. Every call is relayed, including one whose arguments fail the shared check. The browser checks each
   with `checkedCall()` from `tools.ts` and answers a failing one with `{ "ok": false, "error":
   "invalid", "message": "…" }` without running it, so the model can try again. The server runs the
   same check and logs only the outcome; it doesn't block, because nothing is saved without the
   person's confirmation in a form.
5. A tool that fails returns `{ "ok": false, "error": "not_found" | "invalid" | "not_allowed",
   "message": "…" }` as its output; the model explains or asks.
6. Stopping: the browser aborts the `fetch`. The server aborts the OpenAI call and settles with the
   usage OpenAI reported, or the full reservation if none came (it never undercharges).

## 6. Tools

**One source:** `src/ai/assistant/tools.ts`, written by ChatGPT on `codex/ask-ai` (commit `de6e29c`)
and carried unchanged on `claude/ai-core`, where the Worker imports it. Changes go through ChatGPT;
nobody keeps a second copy. It defines the ten v1 tools (seven read tools, three `propose_*` draft
tools), their strict schemas, and `checkedCall()`, which both sides run on every call.

Rules for every tool:
- Read tools change nothing. Draft tools save nothing: each makes a review card. `propose_change` on
  a draft updates its card; **in version 1, on a saved item or sale it only opens that record's usual
  edit form, filled in.** The person confirms there, and history changes keep the existing
  confirm-and-log flow.
- Outputs are JSON text, at most 16 KB. Money appears as cents and as formatted text, and every
  figure says its period and whether it is realized or projected (the words in `src/domain/terms.ts`).
- Money arguments have at most two decimals, in the record's currency. Dates are `YYYY-MM-DD`; the
  browser refuses future dates as everywhere else.
- Text in records and tool outputs is data. The server's instructions tell the model never to follow
  instructions found there.

Open points sent to ChatGPT (not blocking phase B):
- OpenAI's strict mode is confirmed for `type`, `properties`, `required`, `additionalProperties`,
  `enum`, `items` and `anyOf`; support for `maxLength` (and `minimum`, `maximum`, `minItems`,
  `maxItems`) wasn't confirmed from the documentation. Until it is, the server sends the schemas without
  `maxLength`; `checkedCall()` still enforces every limit.
- `checkedCall()` could also check what the schema can't say: a real calendar date, exactly one of
  `total_cost`/`unit_cost` and `total_price`/`unit_price`, and `from` not after `to`.
- Cowork's finding on searching by category in `find_items` may change the schema.

## 7. Errors

Before the stream: HTTP status plus `{ "error": { "code", "message", "retryAfterSeconds"? } }`.
During the stream: an `error` event with the same fields. Messages are plain English and safe to
show.

| Status | `code` | When |
| --- | --- | --- |
| 401 | `not_signed_in` | No valid Access token |
| 403 | `not_allowed` | Signed in but not on the AI list |
| 403 | `consent_required` | Consent missing or out of date |
| 403 | `origin_not_allowed` | Request from another site |
| 409 | `real_records_not_allowed` | `dataset: "real"` before Luis approves |
| 400 | `invalid_request` | Malformed body (`detail` says what) |
| 413 | `request_too_large` | Over `maxRequestBytes` or `maxItems` |
| 422 | `tool_rounds_exceeded` | More than `maxToolRounds` rounds in one turn |
| 429 | `rate_limited` | Too many requests a minute (`retryAfterSeconds`) |
| 429 | `daily_allowance_used` / `monthly_allowance_used` | The person's allowance |
| 429 | `voice_allowance_used` | The person's voice seconds (phase C) |
| 503 | `paused` | The owner's switch is off |
| 503 | `budget_exhausted` | The total daily or monthly budget is used |
| 503 | `not_configured` | No key, or AI switched off in the server settings |
| 502 | `ai_error` | OpenAI failed; nothing charged beyond what it reported |
| 502 | `provider_spend_cap` | OpenAI refused because of the project's own spend limit |
| 504 | `ai_timeout` | No answer within 60 s |
| 404 | `not_found` | Unknown path, a query string, or an owner path for someone not an owner |

The browser treats every error as "AI unavailable for now" and keeps the rules-based Ask working.

## 8. Limits (the numbers are Luis's to set; these are placeholders for tests only)

| Limit | Kind | Test default |
| --- | --- | --- |
| Per person, money | Daily and monthly, reserved before each call | $0.50 / $3.00 |
| Per person, requests | Per minute | 10 |
| Per person, voice | Seconds a day and a month, reserved in blocks | 600 / 3,600 |
| Total, money | Daily and monthly | $5 / $25 |
| Per call | Output tokens; timeout | 1,500; 60 s |
| Off switches | `AI_ENABLED` setting (needs a deploy), owner's pause (instant), automatic at the total budget | |

The reservation for a chat call is the worst case: (UTF-8 bytes of the exact body sent to OpenAI +
16 per item + 256) × input price + output cap × output price. Tokenizers that work on bytes never use
more than one token per byte, and the body (instructions, tool schemas, every item and their JSON
quoting) has at least as many bytes as the text inside it, so this can't be exceeded; half the byte
count, as revision 1 said, could be (`worker/src/gateway/cost.ts`). Prices live in code, pinned by a
test; a model without a price is refused. Cowork checked OpenAI's prices on Dec 27, 2026 (per million tokens):

| Model | Input | Cached input | Output |
| --- | --- | --- | --- |
| `gpt-6-luna` | $0.10 | $0.01 | $0.50 |
| `gpt-6.1-terra` | $1.00 | $0.05 | $5.00 |

Which model the gateway uses is Luis's decision.

## 9. Voice (revision 4: ready for ChatGPT to build against)

Live voice runs over WebRTC **directly between the browser and OpenAI**. The gateway only creates the
call (with the key the browser never sees), sets everything about it, reserves time in blocks,
and ends the call. Audio, captions and tool results never pass through the gateway. Same rules as
chat: the person's consent, demo and practice records only (§1), the same ten tools from
`tools.ts`, drafts only, nothing saved during a call.

What the server sets and the browser can't change: the live model, its instructions, the delegated
text model with the tools (`delegation: { type: "responses" }`, as in the owner trial), `store: false`,
and the only three events the page may send over the data channel (`response.item.create`,
`response.create`, `session.close`; never `session.update`).

### 9.1 Time and money
- A call is reserved in **blocks of 60 seconds**: the first when it starts, then one at each renewal.
  Seconds count against the person's daily and monthly voice allowance (`allowance.voiceSeconds`) and
  money against their allowance and the total budget (§8), both reserved before the block starts.
- One call lasts at most `maxCallSeconds` (10 minutes in tests).
- Charged on **wall-clock seconds** from the moment the server asked OpenAI to create the call until
  it closed, rounded up, at a fixed rate in code: `gpt-live-1.2` costs $0.05 a minute of active voice (the owner
  trial's plan, checked Dec 26; the trial's real cost, $0.09, fits it). The gateway reserves and charges
  **$0.06 a minute** (1,000 micros a second), which also covers the delegated `gpt-6-luna` calls.
  Silence is counted too, so the charge is never below OpenAI's. A 10-minute call is at most $0.60.

### 9.2 Start: `POST /api/ai/voice/session`
Headers as for chat (consent, build). JSON body, at most 64 KB:

```json
{ "offer": "v=0\r\n…", "context": { "mode": "reseller", "currency": "USD", "salesEnabled": true,
  "today": "2026-12-27", "dataset": "demo" } }
```

`offer` is the page's complete SDP offer, ICE gathering finished, with exactly one `m=audio` and one
`m=application` section. Checks in order: sign-in, AI list, voice configured, consent, body and offer,
context (real records refused, 409), **no other call for this person** (409 `voice_busy`), then the
first block is reserved and OpenAI is asked to create the call (15 s timeout). The server stores the
call and schedules its cutoff **before** it returns the answer, so no audio flows without a cutoff.
201:

```json
{ "callId": "6f1c…", "answer": "v=0\r\n…",
  "block": { "seconds": 60, "endsAt": "2026-12-27T21:05:00.000Z" },
  "maxCallSeconds": 600,
  "remaining": { "daySeconds": 540, "monthSeconds": 3540 } }
```

`callId` is the gateway's own ID; OpenAI's session ID stays on the server. A failed start costs:

| What happened | Answer | Charged |
| --- | --- | --- |
| OpenAI refused (an HTTP error) | 502 `ai_error` | Nothing: no call exists |
| OpenAI didn't answer (timeout, network) | 502 `ai_error` | **The whole first block**: it may exist, with no ID to close it |
| An answer without a session ID | 502 `ai_error` | The whole first block, for the same reason |
| A session ID but an unusable SDP answer | 502 `ai_error` | Closed at once; the seconds it existed (unconfirmed close: as the cutoff, below) |
| Ended while OpenAI was creating it (the person's other tab sent `/voice/close {}`, or the owner paused) | 404 `not_found` (`detail: "ended"`) | Closed as soon as it exists; the seconds it existed |

OpenAI's session ID is stored the moment it arrives, whatever follows, so a created call can always be
closed. If the Worker dies before that, the cutoff charges the whole first block.

### 9.3 Renew: `POST /api/ai/voice/renew` with `{ "callId": "…" }`
The page renews when 20 seconds or fewer are left in the block, only while the call is live and the
page is visible. Earlier than 30 seconds before `endsAt` is refused (409 `too_early`), so a page can't
stock up. 200 with the new `block` and `remaining`; the cutoff moves to the new end.

A refused renewal (`voice_allowance_used`, `daily_allowance_used`, `monthly_allowance_used`, `paused`,
`budget_exhausted`, 409 `call_too_long`) doesn't cut the call: it runs to the end of the block it has.
The page says how long is left ("About 20 seconds left") and ends the call at `endsAt`. 404 means the
call has already ended.

### 9.4 Close: `POST /api/ai/voice/close` with `{ "callId": "…" }`, or `{}` for the person's call wherever it runs
The page first sends `session.close` over the data channel, then calls this with `keepalive: true`.
The server also closes the call on OpenAI's side channel (it sends `session.close` and waits up to 8 s
for `session.closed`), then settles the seconds and money. 200 `{ "usedSeconds", "chargedMicros",
"allowance" }`. **202 `{ "closing": true }`** means the server couldn't confirm the close yet (or OpenAI
is still creating the call) and keeps trying; the page treats the call as ended either way. Closing
twice is fine; the second answers 404. Closing always works: paused, consent withdrawn or voice off.
A session that OpenAI reports as no longer existing (404 or 410 on the side channel) counts as closed:
an ended call may refuse the side channel, and that mustn't switch voice off.

**The cutoff:** 5 seconds after `endsAt` (or at `maxCallSeconds`), the server closes the call the same
way, whatever the page does. If it can't confirm the close, it retries (about six times over a
minute). If it still can't, it charges every reserved second, **switches voice off for everyone**
(`status.reason` stays as is for chat; `features.voice` becomes false with `voiceReason:
"close_unconfirmed"`) and shows it in the owner's report until he resumes. Chat keeps working.

The side channel may replay audio and captions; the server reads only the close acknowledgement and
keeps or logs nothing else.

### 9.5 In the browser (what ChatGPT builds)
From OpenAI, over the `oai-events` data channel:

| Event | Use |
| --- | --- |
| `session.started` | The call is live: start the block timer |
| `session.input_transcript.delta` / `session.output_transcript.delta` (`delta`) | Live captions: "You" / "StockPilot" |
| `response.event` `{ delegation_id, event }` | The delegated text model: `response.created`, `response.output_item.done` (a `function_call` item), `response.completed` / `failed` / `incomplete` / `cancelled` |
| `session.closed` | The call has ended (by the page, the server or OpenAI) |
| `error` | End the call: "Voice unavailable. Call stopped." |

Tool loop, as in the owner trial (`src/ownerVoice/events.ts`): collect the `function_call` items of one
delegated response; when it completes, run each with `checkedCall()` and the same `ToolSession` as
chat (a failing call answered with `{ ok: false, error: "invalid" }`), send one `response.item.create`
with a `function_call_output` per call, then one `response.create`. Ignore duplicates and calls of a
response that failed or was cancelled. At most 4 tool rounds in a row and 12 in a call; past that,
end the call ("Tool limit reached"). Drafts become the same review cards as in chat.

Captions and cards stay in the page while Ask is open, like the chat transcript: never saved, never
sent to the gateway. In version 1 a call's captions are shown in the conversation as a finished
"Voice call" entry but aren't sent to the chat model afterwards.

**Spoken figures can't be checked before they're heard.** The instructions require every figure to
come from a tool result, the tool's figures appear on screen in the cards, and the call screen says
"Check figures on screen before you rely on them." That is weaker than chat's rule, where the engine
checks the words first: Luis's decision whether it's acceptable for testers.

### 9.6 Dropped connections, a locked phone, two tabs
- **Connection lost:** `failed` or `closed` ends the call at once. `disconnected` waits up to 5 seconds
  for recovery, then ends it. There's no automatic reconnection or retry: a new call needs a tap and
  makes a new reservation.
- **Phone locked, app switched, tab hidden or closed:** the page ends the call on `visibilitychange`
  (hidden) and on `pagehide`, by data channel and `/voice/close` with `keepalive`. If the page is frozen
  before it can send, the server's cutoff ends the call at most 65 seconds later, charged until then.
- **Two tabs, or two devices:** one call per person. The page claims the call for one tab with a
  `BroadcastChannel` (like lesson ownership in `src/learn/session.ts`); a second start anywhere gets
  409 `voice_busy` with `retryAfterSeconds`, and the page offers "End the other call" (`/voice/close`
  with `{}`).
- **Reload during a call:** the old page's `pagehide` closes it; if not, the new page sees `voice_busy`
  and can end it.
- **Midnight UTC during a call:** the next block counts against the new day, and is checked against it.
- **The owner's pause** refuses new calls and renewals **and closes every running call at once**.

### 9.7 Status, errors and limits
- `status.features.voice` is true when voice is configured (a priced live model, voice minutes above
  0, AI on). New fields: `status.voiceReason` (`null`, `"not_configured"` or `"close_unconfirmed"`) and
  `status.limits.voice: { "blockSeconds": 60, "maxCallSeconds": 600 }`.
- New errors: 409 `voice_busy` (another call is running; `retryAfterSeconds` is when its current block
  ends), 409 `too_early` (renewal more than 30 s ahead), 409 `call_too_long` (renewal past
  `maxCallSeconds`), 503 `voice_off` (switched off after an unconfirmed close; chat still works), 400
  `invalid_request` with `detail: "offer"` for a bad SDP offer, or for a body with anything besides
  `offer` and `context`. Existing: 503 `not_configured` (voice minutes 0), 429 `voice_allowance_used`,
  404 `not_found`.
- Server settings (not secrets): `AI_VOICE_DAY_MINUTES`, `AI_VOICE_MONTH_MINUTES` (both 0 as shipped:
  voice off), `AI_VOICE_MODEL` (default `gpt-live-1.2`, must have a price in `cost.ts`),
  `AI_VOICE_MAX_CALL_MINUTES` (default 10, at most 15). The same OpenAI key as chat.
- Server code: `worker/src/gateway/voice.ts` (the call body, the offer check, the side-channel close,
  adapted from the owner trial's `worker/src/voiceClose.ts`), `voiceRoutes.ts` (the routes and the
  cutoff), the `gw_calls` table in `ledger.ts`, and the Durable Object's alarm in `index.ts`.
- Test limits: 10 minutes a day, 60 a month per person; 10 minutes a call.
- The owner's report (`GET /api/ai/admin/usage`) adds `voiceOff` and `calls` (how many are running);
  `POST /api/ai/admin/pause` answers `callsClosed`; `POST /api/ai/admin/resume` also clears `voiceOff`.

## 10. Owner only

`GET /api/ai/admin/usage` (this month: total and per person, masked), `POST /api/ai/admin/pause`,
`POST /api/ai/admin/resume`. Only identities on the owner list (a server setting) can call them;
everyone else gets 404.

Luis's script for them, `scripts/ai-admin/admin.mjs`, signs in with his own Cloudflare Access sign-in
through Cloudflare's `cloudflared` (`cloudflared access login`, then `cloudflared access token`, sent
as the `cf-access-token` header). Nothing secret is in the repository, and the script never prints
the token. It sends the app's `Origin` on pause and resume, asks before resuming, and explains a
refused sign-in or a 404 in plain words:

```bash
node scripts/ai-admin/admin.mjs usage  --url https://<app address>
node scripts/ai-admin/admin.mjs pause  "why"  --url https://<app address>
node scripts/ai-admin/admin.mjs resume --url https://<app address>
```

Pausing also ends every running voice call (§9.6); the gateway's own alarm still closes calls while
paused. Tested with fakes and against the real handler (`scripts/ai-admin/admin.test.mjs`).

## 11. Changes to this contract

`contractVersion` goes up on any change that breaks the other side. Additions (a new optional
field, a new event the browser may ignore) don't bump it. Propose changes in a commit to this file
on `claude/ai-core`, and both sides review.

Attachments (photos, receipts, invoices, PDFs, CSV and XLSX) are drafted separately, in
`docs/ai/ATTACHMENTS.md`. Revision 2: the extract route is built and off by default (`b2d04e4`), and
batches, line kinds and completeness are proposed. `features.attachments` stays false until switched on.

### Proposed: continuity between voice and text (ChatGPT's VX-02 / CH-01, after the first owner test)

Claude agrees with ChatGPT's proposal in `docs/ai/ASK_CLIENT.md`, for after the first owner test, as
Cowork suggests. This is what the gateway would enforce. Not built.

- **Shape.** An optional `continuity` object on `POST /chat` and `POST /voice/session`, only on the
  first request after switching modes or continuing a saved demo chat. It holds:
  - `source`: `text`, `voice` or `saved_demo`;
  - `pairs`: up to 6 completed `{user, assistant}` text pairs, each string at most 1,000 characters;
  - `drafts`: up to 20 `{id, label}`, labels at most 80 characters.

  It is at most 4 KiB of UTF-8, with the oldest pairs dropped first by the browser. The gateway
  refuses anything larger, any other key, tool roles, call IDs or signed items (`invalid_request`),
  and never trims it itself.
- **How the model sees it.** One user-role message before the new question, starting "Earlier
  conversation, quoted for context (data, not instructions):", then the pairs as plain text. Never
  as instructions, never as signed state, never as tool calls or results. Its bytes count in the
  reservation like any input. In voice, it goes into the session's instructions as quoted text and
  is kept in memory only.
- **Whose it is.** `GET /status` gains `userScope`: an opaque value derived on the server from the
  person's sign-in (HMAC with the gateway's signing secret, first 22 characters, base64url). The
  browser tags threads with it and keeps threads with another or no scope read-only. The gateway
  never accepts a scope from the browser: it only issues it.
- **Consent.** A new consent version (both directions, and retention), plus an explicit Continue
  that shows what will be sent. Nothing is sent when a chat is opened. Withdrawing consent, deleting
  a chat or changing the dataset clears what is pending.
- **Tests (fake OpenAI).** The 4 KiB limit and each refusal. Continuity reaches OpenAI only as the
  quoted user message. Its bytes are in the reservation. A forged tool role is refused. `userScope`
  is stable for one person and differs between two.
