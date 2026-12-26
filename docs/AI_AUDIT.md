# AI audit: what exists, what works, what's outdated, what's left

_2026-12-25. Audited on `claude/beta-rc-3` (RC3). Every check ran locally against mocked or fake
AI services: no real AI request, no deploy, no change to the live scanner Worker. Costs are in
`docs/AI_COSTS.md`, the owner-only test version in `docs/AI_OWNER_TEST.md`._

## 1. Summary

StockPilot's AI is **built, tested and switched off**. The production site and the private beta
contain no AI, and every beta build refuses an AI address (`scripts/beta-ai-guard-check/run.sh`).
The AI code is in every build but only runs in a build given a backend address: today that's the
test build (mocked) and, after this work, the owner-only AI test build.

| Area | Implemented | Works (tested) | Outdated | Needs development |
| --- | --- | --- | --- | --- |
| Photo scanner | Yes | Yes, mocked browser tests plus the Worker in Cloudflare's local runtime | Live Worker config names Sonnet 5.5 (5.6 is current, same price) | Measured model choice on real photos (billed, owner) |
| Product identification | Yes (name, brand, model, category, condition, confidence) | Yes | – | Accuracy unknown until the comparison runs |
| AI product descriptions | Partly: a 1–2 sentence description from the scan, put in Notes | Yes | – | A "write a listing description" feature doesn't exist (a product decision) |
| Explain with AI | Yes | Yes (numbers checked against the calculation) | – | A lesson; real-world wording quality |
| Question matching ("Ask AI to understand the question") | Yes (50+ question types, 7 periods) | Yes | – | A lesson |
| Smart Insights | Rule-based by design; AI only words or matches, never calculates | Yes | – | Nothing required. AI-written insights would be new work and a product decision |
| Cloudflare Worker | Yes: invite codes, limits, budget, kill switch, admin | Yes: 113 unit tests, two local-runtime checks | Model list lacked 5.6; `schema_enforcement_failed` unhandled (both fixed on `claude/ai-owner-test`) | CPU time not measured on Cloudflare |
| Anthropic API integration | Official SDK, structured outputs, effort `low`, no retries, 25 s timeout | Yes, against a fake API | SDK 1.3.0's types lack the newest stop reason (handled in code) | – |
| Usage limits and cost protection | Yes, plus five new safeguards on the owner branch | Yes | – | Accounts before ~100+ users |
| Privacy | Yes: opt-in, nothing stored by the Worker, minimal data sent | Yes | – | Privacy policy before any public launch |
| AI onboarding and tutorials | Scanner lesson, Settings → AI scanner, tester guide | Yes | – | Lesson for Explain with AI and question matching |

## 2. Each area in detail

### 2.1 Photo scanner and product identification

- **Code:** `src/pages/dialogs/ScanPanel.tsx` (the panel inside Add item),
  `src/pages/ScannerSettings.tsx`, `src/ai/scanClient.ts`, `src/ai/scanSchema.ts` (prompt, schema,
  validation, shared with the Worker), `src/ai/applySuggestion.ts`, `src/lib/images.ts`; Worker
  `worker/src/handler.ts` (`/v1/scan`), `claude.ts`, `image.ts`.
- **How it works:** the person picks a photo and taps **Analyze photo**; nothing is sent before
  that. The app shrinks it to 1,600 px (JPEG). The Worker checks the invite code, limits and
  budget, checks the image (real JPEG/PNG/WebP, ≤ 4 MB, ≤ 8,000 px), reserves the worst-case cost,
  and asks Claude for a fixed JSON shape. Both the Worker and the app validate the answer.
- **What's filled:** name, category, condition and notes (description, brand, model, visible
  condition). **Never** cost, quantity or prices: the schema has no price fields, and any extra
  fields in an answer are dropped (tested).
- **When unsure:** "unrecognized" and "partly identified" fill only what was seen. A declined photo
  shows "couldn't analyze this photo", never an error to debug.
- **Tests:** `e2e/scanner.spec.ts` (19 tests per project: every result type, invented fields
  ignored, malformed answers, bad files, invite codes, limits, budget, retries, timeouts, cancel,
  corrections kept, phones, backups exclude the code, the lesson), `src/ai/*.test.ts`, the Worker
  suite, `worker/scripts/integration-test.mjs`.
- **Outdated:** the live scanner Worker's `wrangler.toml` uses `claude-sonnet-5-5`. Sonnet 5.6 is
  current at the same price; the owner test uses it. The live Worker is untouched by the owner's
  decision.
- **Needs:** the billed comparison of Haiku 5.5, Sonnet 5.6 and Opus 5.6 on ~30 real photos (about
  $1, at most ~$3.20; `docs/AI_SCANNER.md` §6) to pick a model on evidence. Until then, accuracy is
  unknown.

### 2.2 AI product descriptions

- The scan returns a 1–2 sentence factual description, which goes into the item's Notes with the
  brand, model and visible condition. The person reviews it before saving.
- **There's no separate "write a marketplace listing" feature.** Building one (title and
  description for eBay or Etsy, in the person's tone) would be a new feature: a new Worker mode,
  limits and tests. It's a product decision for the owner, not a gap in what exists.

### 2.3 Explain with AI and question matching (Smart Insights assistant)

- **Code:** `src/pages/assistant/AssistantPanel.tsx`, `src/ai/assistantClient.ts`,
  `src/ai/explainSchema.ts`; Worker `/v1/assistant` (`interpret` and `explain`).
- **The engine calculates; AI only words.** Every figure comes from `src/insights/`. "Explain with
  AI" sends only the question and that calculation's figures (not notes, photos or the rest of the
  inventory), after the person confirms. Wording with any number that isn't in the calculation is
  thrown away by the Worker **and** again by the app (tested with a server that lets one through).
- **Question matching** maps an unrecognized question to one of the supported questions and a
  period. The answer is then calculated from the records as usual.
- **Shares** the scanner's invite code, limits and budget.
- **Tests:** `e2e/assistant.spec.ts` (opt-in, what's sent, unverified wording never shown,
  mapping, no AI in the standard build, accessibility), `src/ai/explainSchema.test.ts`, Worker tests.
- **Needs:** a short lesson (see 2.8); real wording quality is unmeasured until the owner test.

### 2.4 Smart Insights

Rule-based by design (`src/insights/rules.ts`, `calculations.ts` and the rest). No AI produces insights, and the
product rules say AI never calculates. Nothing is missing. AI-written insights would be a new
feature and would need the owner's decision.

### 2.5 The Cloudflare Worker

- **Live:** `stockpilot-scanner` (`worker/wrangler.toml`). Cowork's read-only check (2026-12-26):
  `SCANNER_ENABLED=true` and an `ANTHROPIC_API_KEY` secret is present, **but that key expired on
  2026-12-10**, so any scan fails at Anthropic and nothing can be billed. Its `/health` still says
  "ready", because "ready" only checks that the settings are valid and a key is present (see 2.6).
  Two requests and no errors in the last 30 days; Workers Free. Not modified, deployed or called in
  this work.
- **What it has:** invite codes (stored only as keyed hashes), brute-force lockout, per-minute and
  daily limits per code, a daily limit for everyone, a monthly budget with worst-case reservation
  before each call and self-correction after an overrun, a `SCANNER_ENABLED` switch, admin
  endpoints that refuse any browser, CORS allow-list, upload checks, no automatic retries (a retry
  could bill twice), and refusal fallbacks deliberately off (they would bill a second model).
- **Fixed on `claude/ai-owner-test`:**
  - Model list now includes Sonnet 5.6 and Opus 5.6 (prices pinned by a test).
  - `schema_enforcement_failed`: Sonnet/Opus 5.6 can stop without producing the JSON. It's now
    treated as an unusable answer (502, charged, retryable) instead of falling through to the parser.
  - Five new safeguards (§3).
- **Not measured:** CPU time per request on Cloudflare (the free plan allows 10 ms). If it's
  exceeded, Workers Paid ($5 a month) fixes it.

### 2.6 Anthropic API integration

- Official `@anthropic-ai/sdk` 1.3.0, `maxRetries: 0`, 25-second timeout, structured outputs
  (`output_config.format` with a JSON schema), effort set explicitly to `low` (Sonnet/Opus 5.6
  default to `medium`, and their thinking can't be turned off).
- The API key lives only in the Worker as a secret. The app never has it.
- **"Ready" doesn't prove the key works.** `/health` and `admin.mjs usage` say "ready" when the
  settings are valid and a key is present; the Worker never calls Anthropic to check it. An
  expired or revoked key shows up only on the first real request ("AI scanning isn't available
  right now", nothing billed). The owner guide's last setup step is one scan for that reason.
- **When the account can't pay** (spend limit, organization cap, credit): its own outcome since
  2026-12-26 (§3), from the error responses Anthropic documents.
- **Outdated:** SDK 1.3.0's types don't list `schema_enforcement_failed`; the code checks for it
  anyway. Upgrading the SDK is optional and should come with its changelog check.

### 2.7 Privacy and data handling

- Nothing is sent until the person taps Analyze or confirms Explain.
- The Worker doesn't store or log photos, questions, answers or item names. Its logs hold an event
  name, the code's ID, token counts, cost and timing (checked in `handler.ts`).
- Anthropic deletes API inputs and outputs within 30 days and doesn't train on them by default
  (shown to users, with a link; re-check before launch). Zero data retention needs an agreement
  with Anthropic.
- The invite code stays on the device and is never in backups (tested).
- **Needs:** a privacy policy update before any public launch; tell testers not to photograph
  people or documents.

### 2.8 AI onboarding and tutorials

- **Exists:** the "Adding items with the AI scanner" lesson (`src/learn/lessons.ts`, never sends a
  photo; shown only when the scanner is on), Settings → AI scanner (invite code, "Check code",
  privacy text), the scan panel's privacy note, `docs/AI_SCANNER.md`, the tester guide.
- **Needs:** a short lesson for **Explain with AI** and **Ask AI to understand the question**:
  where the buttons are, what's sent, that AI never changes a figure. Small, and safe to build
  with the existing lesson engine. Not built yet: it would change the beta's lesson list, so it
  belongs with the next release candidate.

## 3. The $10-a-month safeguards (built and tested on `claude/ai-owner-test`)

Already in the Worker, kept: the monthly budget (worst case reserved before each request), daily
limits per code and for everyone, a per-minute limit per code, and `SCANNER_ENABLED`.

New:

| Safeguard | Setting | What it does | Tested |
| --- | --- | --- | --- |
| **Monthly allowance per code** | `MONTHLY_BUDGET_PER_CODE_USD` (owner test: $5) | One code (one person or device) can't use the whole budget. Reserved before each request, like the budget; abandoned requests are charged to their code | Unit (50 simultaneous requests give exactly 2), API, local runtime |
| **Per-minute limit for everyone** | `SCANS_PER_MINUTE_GLOBAL` (owner test: 8) | Stops a burst across many codes, e.g. a leaked set of codes | Unit, local runtime |
| **Emergency pause** | `node scripts/admin.mjs pause "<reason>"` / `resume` | Instant, kept in the Worker's storage (no redeploy, survives restarts). Every scan, AI answer and "Check code" is refused; nothing reaches the AI and nothing is counted | Unit (persists), API (needs the admin token, refused from any browser), local runtime |
| **Usage report** | `node scripts/admin.mjs usage` (`/admin/usage`) | Spend and reservations by code and by purpose (scan, question matching, explanation), the last 31 days, % of budget used, projected month-end spend | Unit, API, local runtime |
| **Warnings** | In the usage report | At 50%, 80% and 95% of the budget; when the pace would exhaust it before month end; overruns; a code at 80% of its allowance; paused | Unit |
| **The AI account can't pay** | (Anthropic's side) | When the workspace's own spend limit, the organization's cap or the credit is reached (402 `billing_error`, 429 `enforced_spend_limit_reached`, 400 "reached your specified … API usage limits", as Anthropic documents them; "credit balance is too low" matched by its wording), the app says so plainly, with no "Try again"; nothing is charged and the scan is given back. Before, it said "the AI service had a problem, try again" or "busy" | Unit (each documented response), local runtime (400 and 402 through the real SDK), browser |

All of these are **server-side**: the app can't skip them, and a modified app gets the same
refusals. Each new setting is off unless set, so the live scanner Worker's behaviour can't change
by accident if this code ever reaches it. A typo in either setting switches AI off rather than
guessing (tested). The app shows each new refusal in plain words; a busy minute can be retried
(browser tests, `e2e-ai-owner/`).

**Outside backstops (Anthropic Console), as Cowork found them on 2026-12-26:** a workspace
"StockPilot Scanner Beta" with its own **$10-a-month spend limit** (the organization's limit is far
higher), about $10 of prepaid credit with **auto-reload off**, 30-day retention, and **no usable
key** (the only one expired on 2026-12-10). The owner test's new key goes in that workspace, with an
expiry of about 90 days (`docs/AI_OWNER_TEST.md` §2). Then even a Worker bug can't spend more than
$10 a month. No usage alerts are set; the Worker's own warnings cover that.

## 4. What's left before AI could reach testers or customers

1. **Owner test** (this branch, needs the owner): deploy the separate Worker, add a key, turn it on,
   use it for 2–4 weeks with the $10 cap. Measures real cost per request, accuracy and CPU time.
2. **Model choice** on evidence: the comparison script (about $1).
3. **Explain/question lesson** (small).
4. **Accounts or automatic code issuing** before roughly 100 users: invite codes are typed by hand
   and limits are per code. Sign-in accounts are an architectural change and need the owner's
   approval.
5. **Privacy policy** and terms covering AI, before a public launch.
6. **A pricing decision**: at ~$0.22 per user per month on Sonnet (mixed use), AI for 1,000 users
   is ~$220 a month, far above $10. Options: Haiku if accurate enough (~$11), a paid tier, or
   tighter per-person allowances.
