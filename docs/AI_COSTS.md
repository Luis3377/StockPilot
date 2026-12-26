# AI operating costs: estimates for 10, 100, 500 and 1,000 users

_Prepared 2026-12-25 for the owner. No AI request was made to produce these figures. Every number
below is an estimate from published prices and token counts worked out from StockPilot's own code.
Run the measured comparison (§6) before relying on them._

## 1. Prices used (checked 2026-12-25)

Anthropic API, pay as you go, US dollars per million tokens. Sources: Anthropic's pricing page
(platform.claude.com/docs/en/about-claude/pricing), read on 2026-12-25, and Anthropic's current
model table.

| Model | Model ID | Input | Output | Notes |
| --- | --- | --- | --- | --- |
| Claude Haiku 5.5 | `claude-haiku-5-5` | $0.10 | $0.50 | Prompts up to 100K tokens (StockPilot's are ~4K). $0.50 / $2.50 above that |
| Claude Sonnet 5.6 | `claude-sonnet-5-6` | $2.00 | $10.00 | Same price as Sonnet 5.5. The owner test's default |
| Claude Opus 5.6 | `claude-opus-5-6` | $4.00 | $20.00 | Same price as Opus 5.5 |

Also relevant:
- **There is no free tier or monthly fee.** Credits are bought in advance; the smallest purchase is $5.
- **Prompt caching:** Sonnet 5.6 reads a cached prefix at $0.10 per million tokens (5% of its input
  price), Opus 5.6 at $0.20. Writing to the 5-minute cache costs 1.25× the input price. Not used
  today. See §5.
- **Batch processing is 50% off**, but answers can take hours. That doesn't suit a person waiting
  on a scan, so it's not used.
- **US-only processing** (`inference_geo`) costs 1.1×. The Worker doesn't request it.
- **Thinking:** on Sonnet 5.6 and Opus 5.6 thinking can't be turned off, and its tokens bill as
  output. The Worker sets effort to `low` (the default is `medium`) to keep it short. The output
  ranges below allow for it.

Cloudflare (developers.cloudflare.com, pricing pages updated 2026-12-21):
- **Workers Free, $0:** 100,000 requests a day, 10 ms of CPU per request. SQLite-backed Durable
  Objects are included (100,000 requests a day, 5 GB storage).
- **Workers Paid, $5 a month:** includes 10 million requests and 30 million CPU-milliseconds a
  month, and allows far more CPU time per request.

## 2. What one request uses

Token counts are worked out from the code:
- **Image tokens:** Anthropic counts an image as ⌈width ÷ 28⌉ × ⌈height ÷ 28⌉ tokens. The app sends
  photos at most 1,600 px on the long side (`src/lib/images.ts`), so a typical 4:3 phone photo is
  1,600 × 1,200 = 58 × 43 = **2,494 tokens**.
- **Instructions:** measured from the prompts in `src/ai/scanSchema.ts` and `src/ai/explainSchema.ts` (scan 2,701 characters, question
  matching 4,823, explanation 1,156 plus the figures being explained). That's about 3 characters a
  token on the current tokenizer, plus the structured-output schema.

| Request | Input tokens | Output tokens (incl. thinking at low effort) | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 |
| --- | --- | --- | --- | --- | --- |
| Photo scan | ~3,700 (3,500–4,000) | ~500 (300–800) | $0.0006 | **$0.012** ($0.010–0.016) | $0.025 |
| "Ask AI to understand the question" | ~2,000 | ~200 (100–300) | $0.0003 | $0.006 | $0.012 |
| "Explain with AI" | ~1,300 (1,000–1,600) | ~400 (250–500) | $0.0003 | $0.007 | $0.013 |
| **Most the Worker will let one scan cost** (it reserves this before calling) | 7,135 | 2,048 | $0.0017 | $0.035 | $0.070 |

The last row is a hard limit, not a guess. Before every request the Worker reserves the most that
request could cost, and refuses it if the reservation doesn't fit in what's left of the budget.

**One real data point** (Cowork's account check, 2026-12-26): November's API usage was 7,760
input and 578 output tokens on Sonnet 5.5, billed $0.02 (7,760 × $2 + 578 × $10 per million =
$0.021, so the prices above match the bill). If that was two scans, as the live scanner's two
requests suggest, each used about 3,900 input tokens (estimate above: ~3,700) and about 290 output
tokens (estimate: ~500, so the output estimate may be high). Two requests are too few to change
the tables; the owner test will measure properly.

## 3. How much people use it (assumptions)

The owner should replace these with real numbers once the owner test has run for a few weeks.

| Profile | Scans a month | AI questions a month | Cost a month: Haiku | Sonnet | Opus |
| --- | --- | --- | --- | --- | --- |
| Light (adds a few items a week) | 10 | 5 | $0.008 | $0.16 | $0.31 |
| Typical (adds ~1 item a day) | 30 | 15 | $0.023 | **$0.47** | $0.93 |
| Heavy (a reseller listing in bulk) | 100 | 40 | $0.075 | $1.49 | $2.98 |

**A realistic mix of users.** Not everyone uses AI every month. The mixed estimate assumes, in a
given month: 40% of users don't use AI at all, 35% are light, 20% typical, 5% heavy. That averages
**about $0.22 a user a month on Sonnet 5.6**, $0.011 on Haiku 5.5 and $0.44 on Opus 5.6.

## 4. Estimated monthly cost by number of users

AI cost only, before any budget cap. "Mixed" uses the realistic mix above. "All typical" and
"All heavy" show what happens if usage runs higher.

### Claude Sonnet 5.6 (the owner test's default)

| Users | Mixed | All typical | All heavy | Under a $10 cap |
| --- | --- | --- | --- | --- |
| 10 | **$2** | $5 | $15 | Fits; heavy use would pause AI around day 20 |
| 100 | **$22** | $47 | $149 | AI pauses around mid-month |
| 500 | **$111** | $233 | $746 | AI pauses within the first 3 days |
| 1,000 | **$222** | $466 | $1,492 | AI pauses on the first or second day |

### Claude Haiku 5.5 (about 20× cheaper; accuracy must be compared first, §6)

| Users | Mixed | All typical | All heavy | Under a $10 cap |
| --- | --- | --- | --- | --- |
| 10 | **$0.11** | $0.23 | $0.75 | Fits easily |
| 100 | **$1.11** | $2.33 | $7.46 | Fits |
| 500 | **$5.55** | $11.65 | $37.30 | Mixed fits; all typical pauses near the end of the month |
| 1,000 | **$11.11** | $23.31 | $74.60 | Pauses in the last days of the month (mixed) |

### Claude Opus 5.6 (twice Sonnet; only if it's clearly better at identifying items)

| Users | Mixed | All typical | All heavy |
| --- | --- | --- | --- |
| 10 | **$4** | $9 | $30 |
| 100 | **$44** | $93 | $298 |
| 500 | **$222** | $466 | $1,492 |
| 1,000 | **$444** | $932 | $2,984 |

**What $10 a month covers:** about 800 Sonnet scans (or 1,600 AI answers), which is roughly 45
users with mixed use or 21 typical users. On Haiku it covers about 16,000 scans, roughly 900 users
with mixed use. On Opus, about 23 users with mixed use.

### Cloudflare

| Users | AI requests a month (mixed) | Worker requests a day | Plan |
| --- | --- | --- | --- |
| 10 | ~210 | ~10 | Free ($0) |
| 100 | ~2,100 | ~90 | Free ($0) |
| 500 | ~10,600 | ~460 | Free ($0), or Paid ($5) if the CPU limit is hit |
| 1,000 | ~21,000 | ~920 | Free ($0), or Paid ($5) if the CPU limit is hit |

Each AI request is one Worker request plus about three small usage-ledger calls. Request counts are
nowhere near the free limits at any of these sizes. The open question is **CPU time**: decoding and
checking a photo takes a few milliseconds and the free plan allows 10. It stayed within that in
local tests, but it hasn't been measured on Cloudflare. If Cloudflare reports "exceeded CPU" errors,
Workers Paid at $5 a month fixes it. Serving the app's files is free.

### Totals

| Users | Sonnet 5.6, mixed | Haiku 5.5, mixed | Cloudflare |
| --- | --- | --- | --- |
| 10 | ~$2 a month | ~$0.11 | $0 |
| 100 | ~$22 | ~$1 | $0 |
| 500 | ~$111 | ~$6 | $0–5 |
| 1,000 | ~$222 | ~$11 | $0–5 |

With the $10 cap on, the total AI bill can't pass $10 a month, whatever the number of users. When
the cap is reached, AI pauses until the 1st and everything else keeps working.

## 5. Ways to lower the cost (each needs measuring before relying on it)

1. **Haiku 5.5 for scans** if the comparison shows it identifies items well enough. That's the
   biggest saving, about 20×. One setting (`SCAN_MODEL`).
2. **Prompt caching for question matching.** Its ~2,000-token instructions are the same every
   time; caching could remove most of that request's input cost when questions come within
   minutes of each other. That's only worth it at hundreds of users, and only if the instructions
   are longer than the model's minimum cacheable length. Measure it with `usage.cache_read_input_tokens`.
3. **Smaller photos for scans** (e.g. 1,200 px instead of 1,600) would cut image tokens by ~45%.
   Check first that identification stays as good.
4. **Lower limits per code** (`DAILY_SCANS_PER_CODE`, `MONTHLY_BUDGET_PER_CODE_USD`) to spread a
   fixed budget over more people.

## 6. Turning estimates into measurements (needs the owner's approval: it costs money)

`worker/scripts/compare-models.ts` (`npm run compare-models` in `worker/`; see `docs/AI_SCANNER.md` §6) runs the same 30 photos through
each model and reports accuracy, real token counts and cost. With Haiku 5.5, Sonnet 5.6 and Opus
5.6 it costs about **$1, and at most ~$3.20**. Then a few weeks of the owner test, with
`node scripts/admin.mjs usage`, show the real usage per person and the average cost per request.
Those replace §2 and §3.

## 7. What these estimates don't include

- Taxes, and currency conversion fees outside the US.
- Developer time, support, and a privacy policy update before a public launch.
- **Accounts.** Invite codes work for a private test of tens of people. At 500 or 1,000 users,
  per-person limits need sign-in accounts or at least automatic code issuing. That's an
  architectural change that needs the owner's approval (`docs/AI_AUDIT.md` §4).
- Price changes. Anthropic's prices are set in `worker/src/config.ts` (`MODELS`) and used for the
  budget. If Anthropic changes its prices, update them there; the Worker also raises its
  reservations automatically if a request ever costs more than reserved.
