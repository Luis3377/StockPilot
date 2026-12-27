# StockPilot AI gateway: contract between the browser and the server (version 1, draft)

_Draft by Claude Code, 2026-12-27, for ChatGPT (phase B, the Ask chat screen and browser tools) and
Cowork (tests). Branch `claude/ai-core`. Nothing here is deployed, no key exists, paid AI stays off,
and the beta build keeps refusing any AI address until Luis approves a change._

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
8. **Real records need Luis's approval first.** Until he approves, the server refuses chat requests
   whose context says `dataset: "real"` (`real_records_not_allowed`); demo and practice records work.
   The browser must not send real records to an AI before that either.

## 2. Where it runs (open: decision for Luis before any deploy)

All paths are relative: `/api/ai/...` on the **same origin as the app**. Recommended: Pages
Functions on the beta's Pages project, with the usage ledger in a companion Worker, so the existing
Access sign-in covers the API and no cross-site cookies or CORS are needed. The alternative, a
separate Worker host, needs its own Access app and a second sign-in that a `fetch` can't follow on
an iPhone. The code is the same either way; only the wiring differs.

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
- Micro-dollars: 1,000,000 = $1. Days and months are UTC.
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

`items` is the whole conversation so far, oldest first, in this subset of the OpenAI Responses
input format:

| Item | Who makes it |
| --- | --- |
| `{ "type": "message", "role": "user", "content": "…" }` | The person |
| `{ "type": "message", "role": "assistant", "content": "…" }` | Copied from an earlier `state` event |
| `{ "type": "reasoning", "id": "…", "encrypted_content": "…" }` | Copied from a `state` event, unchanged |
| `{ "type": "function_call", "call_id": "…", "name": "…", "arguments": "{…}" }` | Copied from a `state` event, unchanged |
| `{ "type": "function_call_output", "call_id": "…", "output": "{…}" }` | The browser, after running a tool |

Server checks (400 `invalid_request` with a `detail`, or 413 `request_too_large`):
- no other item types or roles; a user message is at most `maxMessageChars`;
- at most `maxItems` items and `maxRequestBytes` bytes; a tool output is at most 16 KB;
- the last item is a user message, or the outputs answering **every** `function_call` of the
  model's previous turn;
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
| `tool_call` | `{ "call_id", "name", "arguments" }` | A complete, schema-checked tool call (arguments parsed as JSON) |
| `state` | `{ "items": [ … ] }` | Exactly what the browser appends to `items` before its next request (assistant message, reasoning, function calls) |
| `usage` | `{ "inputTokens", "outputTokens", "costMicros", "allowance": { "day", "month" } }` | Real cost of this call |
| `done` | `{ "status": "completed" \| "requires_tool_results" \| "incomplete", "reason"? }` | Last event; `incomplete` with `reason: "max_output_tokens"` |
| `error` | `{ "code", "message", "retryAfterSeconds"? }` | Replaces `done`; the stream ends |

### 5.3 Tool loop
1. `done.status` is `requires_tool_results`: the browser runs every `tool_call` locally, in order.
2. It appends the `state.items`, then one `function_call_output` per call (same `call_id`), and posts
   `/chat` again with the same `turnId`.
3. At most `maxToolRounds` rounds after the latest user message; one more is refused with 422
   `tool_rounds_exceeded` and nothing is charged.
4. A tool that fails returns `{ "ok": false, "error": "not_found" | "invalid" | "not_allowed",
   "message": "…" }` as its output; the model explains or asks.
5. Stopping: the browser aborts the `fetch`. The server aborts the OpenAI call and settles with the
   usage OpenAI reported, or the full reservation if none came (it never undercharges).

## 6. Tools (open: ChatGPT may refine names and fields before building)

The schemas live in one shared module, `src/ai/assistant/tools.ts` (name, description, JSON schema;
no implementation). The server sends them to OpenAI and checks every call's arguments against them;
the browser implements them. Outputs are JSON, at most 16 KB, money both as cents and as formatted
text, and every figure labelled with its period and whether it's realized or projected (the same
words as `src/domain/terms.ts`).

Read tools (change nothing):

| Tool | Arguments | Backed by |
| --- | --- | --- |
| `find_items` | `query`, `limit?` (≤ 20) | `matchItem`, inventory list |
| `get_item` | `item_id` | Item record, `stockStatus`, `daysWithoutSale` |
| `get_figures` | `metric` (`profit`, `revenue`, `expenses`, `inventory_cost`, `inventory_worth`, `projected_profit`, `spend`), `period` (`{ "preset": "this_month" \| "last_month" \| "this_year" \| "last_year" \| "last_30_days" }` or `{ "from", "to" }`) | The `*Calculation` functions in `src/insights` |
| `compare_periods` | `metric`, `a`, `b` (periods as above) | `changeCalculation` |
| `rank_items` | `by` (`profit`, `revenue`, `units`, `margin`), `period`, `limit?` | `itemRankingCalculation` |
| `slow_movers` | `min_days?`, `limit?` | `slowMovingCalculation` |
| `restock_candidates` | `limit?` | `lowStockSection`, sales pace |

Draft tools (nothing is saved; each returns a draft ID shown as a review card):

| Tool | Arguments |
| --- | --- |
| `propose_purchase` | `items`: list of `{ name, quantity, total_cost` or `unit_cost, condition?, category?, purchase_date?, source? }` (one receipt can give many) |
| `propose_sale` | `item_id`, `quantity`, `total_price` or `unit_price`, `fees?`, `shipping?`, `sale_date?`, `platform?` |
| `propose_change` | `target`: `{ "kind": "draft" \| "item" \| "sale", "id" }`, `changes`: the fields to change ("Actually I paid $270"). A change to saved history goes through the existing confirm-and-log flow |

Money arguments are numbers in the record's currency; the browser parses them with
`parseMoneyInput` rules and rejects anything it can't read exactly. Dates are `YYYY-MM-DD` and
future dates are refused as everywhere else.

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
| 503 | `paused` | The owner's switch is off |
| 503 | `budget_exhausted` | The total daily or monthly budget is used |
| 503 | `not_configured` | No key, or AI switched off in the server settings |
| 502 | `ai_error` | OpenAI failed; nothing charged beyond what it reported |
| 502 | `provider_spend_cap` | OpenAI refused because of the project's own spend limit |
| 504 | `ai_timeout` | No answer within 60 s |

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

The reservation for a chat call is the worst case: (request bytes ÷ 2 + instructions + tool
schemas) × input price + output cap × output price. Prices live in code, pinned by a test, for
the models Luis approves; an unknown model is refused.

## 9. Voice (phase C; this part is a placeholder and will be filled in before C starts)

`POST /api/ai/voice/session` with an SDP offer returns an SDP answer, as the owner trial does
(`codex/owner-live-voice`). Differences from the trial: per-person seconds instead of one claim per
trial ID; the server reserves a block of seconds, arms an alarm, and closes the session over the
side channel when the block runs out and no more allowance is left; the same tools and the same
draft-only rule as chat; consent and the real-records rule as in §1.

## 10. Owner only

`GET /api/ai/admin/usage` (this month: total and per person, masked), `POST /api/ai/admin/pause`,
`POST /api/ai/admin/resume`. Only identities on the owner list (a server setting) can call them;
everyone else gets 404.

## 11. Changes to this contract

`contractVersion` goes up on any change that breaks the other side. Additions (a new optional
field, a new event the browser may ignore) don't bump it. Propose changes in a commit to this file
on `claude/ai-core`, and both sides review.
