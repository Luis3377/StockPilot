# Owner-only AI test version

_Branch `claude/ai-owner-test` (RC3 + the AI work). Prepared and tested on 2026-12-25 with mocked
AI only. **Nothing is deployed, no key exists for it, and it ships with AI switched off.**_

A separate copy of StockPilot with the AI features on, for the owner alone, to measure real cost,
accuracy and speed under a hard $10-a-month cap before any decision about testers or customers.

## 1. What it is, and what it isn't

| | Owner AI test | Private beta | Production |
| --- | --- | --- | --- |
| Build | `npm run build:ai-owner` → `dist-ai-owner/` | `npm run build:beta` | `npm run build` |
| Label | **AI test** badge; Settings → About says "Owner AI test" | Beta | none |
| AI | Scanner, Explain with AI, question matching | **Refused at build time** (unchanged) | Off |
| Served by | Its own Worker, `stockpilot-ai-owner-test` (`worker/wrangler.owner-test.toml`) | Cloudflare Pages behind Access | GitHub Pages |
| Address | `https://stockpilot-ai-owner-test.<account>.workers.dev` (its own; records stay separate) | `stockpilot-beta.pages.dev` | GitHub Pages |
| Its API calls go to | Only its own address (the build refuses anything else) | nowhere | nowhere |

- **The live scanner Worker (`stockpilot-scanner`) is not touched.** The owner test has its own
  name, so deploying it creates a new Worker; it can't replace the live one. It also has its own
  usage ledger, invite codes and secrets.
- **The beta's rule is unchanged.** `src/lib/betaBuildGuard.ts` still refuses any beta build that
  would turn AI on, and a unit test checks that the owner build's settings can't be used to get
  past it. `scripts/beta-ai-guard-check/run.sh` still passes.
- **Records are separate.** The browser keeps data per address, so what you enter in the owner
  test never mixes with the beta's or production's. Move data only by backup file + Restore.

## 2. Safeguards for the $10 cap

Set in `worker/wrangler.owner-test.toml` (not secret, reviewed in the pull request):

| Setting | Value | Meaning |
| --- | --- | --- |
| `SCANNER_ENABLED` | `"false"` | **AI off until you change it** |
| `SCAN_MODEL` / `SCAN_EFFORT` | `claude-sonnet-5-6` / `low` | Current Sonnet; same price as 5.5 |
| `MONTHLY_BUDGET_USD` | `10` | Hard ceiling for all AI, checked before every request |
| `MONTHLY_BUDGET_PER_CODE_USD` | `5` | Most one code can use in a month |
| `DAILY_SCANS_PER_CODE` / `DAILY_SCANS_GLOBAL` | 25 / 60 | AI requests per day (UTC) |
| `SCANS_PER_MINUTE_PER_CODE` / `SCANS_PER_MINUTE_GLOBAL` | 4 / 8 | Bursts |
| `ALLOWED_ORIGINS` | empty | Only the app on the Worker's own address can call it |

How each works and how it was tested: `docs/AI_AUDIT.md` §3. With Sonnet 5.6, $10 is roughly 800
scans; the daily limit of 60 would allow up to ~1,800 a month, so the budget is what stops it.

**Second, independent cap (recommended, in the Anthropic Console):** a new API key used only by
this Worker, in its own workspace if possible, with a monthly spend limit if the Console offers
one, and prepaid credit with auto-reload off. Then a fault in the Worker can't spend more than the
balance. Cowork can check these without seeing any key: `docs/beta/COWORK_AI_ACCOUNT_CHECK_HANDOFF.md`.

## 3. Turning it on (each step needs the owner; Claude does none of them without a "go")

Run from `worker/` on the owner's computer, signed in to Cloudflare (`npx wrangler login`).

1. **Build and deploy, still switched off:**

   ```bash
   npm --prefix .. run build:ai-owner && npx wrangler deploy -c wrangler.owner-test.toml
   ```

   Check the address it prints shows StockPilot with the **AI test** badge. Scanning says it's
   unavailable. Nothing can be billed yet: there's no key and AI is off.
2. **Secrets** (each asks for the value; never paste them into chat, a file or a commit):

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.owner-test.toml
   ```

   ```bash
   npx wrangler secret put CODE_PEPPER -c wrangler.owner-test.toml
   ```

   ```bash
   npx wrangler secret put ADMIN_TOKEN -c wrangler.owner-test.toml
   ```

   `CODE_PEPPER` and `ADMIN_TOKEN`: long random strings (32+ characters), e.g. from a password
   manager. Keep the admin token in the password manager; the commands below need it.
3. **Turn AI on:** change `SCANNER_ENABLED` to `"true"` in `wrangler.owner-test.toml` and deploy
   again (step 1's command). Check `node scripts/admin.mjs usage` says
   `Scanner: ready · claude-sonnet-5-6` and the budget is $10.00.
4. **Create your code** and enter it in the app under Settings → AI scanner:

   ```bash
   SCANNER_URL=https://stockpilot-ai-owner-test.<account>.workers.dev SCANNER_ADMIN_TOKEN=… node scripts/admin.mjs create "Owner phone"
   ```

## 4. Emergency stop, and everyday checks

- **Stop everything now** (takes effect on the next request, no deploy):

  ```bash
  SCANNER_URL=… SCANNER_ADMIN_TOKEN=… node scripts/admin.mjs pause "reason"
  ```

  `node scripts/admin.mjs resume` turns it back on. The app tells people AI is switched off and
  everything else keeps working.
- **Stronger stops:** set `SCANNER_ENABLED = "false"` and deploy; delete the `ANTHROPIC_API_KEY`
  secret (`npx wrangler secret delete ANTHROPIC_API_KEY -c wrangler.owner-test.toml`); revoke the
  key in the Anthropic Console (stops it everywhere, at once).
- **Usage:** `node scripts/admin.mjs usage` shows spend and reservations by code and by purpose,
  the last 7 days, % of budget, a month-end projection and warnings (50/80/95%, pace, overruns,
  a code near its allowance, paused). Compare its spend with the Console's cost page weekly:
  the Worker counts from token counts and the prices in its code; Anthropic bills from its records.

## 5. What to measure in 2–4 weeks

1. Real cost per scan, per question and per explanation (usage report ÷ requests), against the
   estimates in `docs/AI_COSTS.md` §2.
2. How often scans identify the item correctly, and how often you correct the suggestion.
3. Whether Explain with AI's wording is clear and passes the number check.
4. Cloudflare: any "exceeded CPU" errors (Workers → stockpilot-ai-owner-test → Logs).
5. Then decide: model (run `npm run compare-models` in `worker/`, about $1), whether AI goes to
   testers, and the budget.

## 6. Tests (no AI charges, nothing deployed)

| Check | Command | Result 2026-12-25 |
| --- | --- | --- |
| Worker unit tests (incl. 19 for the new safeguards) | `npm run test:worker` | 107/107 |
| The owner-test Worker in Cloudflare's local runtime, as shipped (off) and switched on locally with a fake AI | `cd worker && npm run test:owner-test` | 19/19 |
| The live scanner's local-runtime check, on the new code | `cd worker && npm run test:integration` | passed |
| Owner build in a browser (badge, own address only, pause, allowance, busy minute, Explain while paused) | `npx playwright test -c playwright.ai-owner.config.ts --trace off` | 8/8 (desktop + iPhone 13) |
| Owner build guard | `npm test` (`src/lib/aiOwnerBuildGuard.test.ts`) | included |
| Every beta build still refuses AI | `scripts/beta-ai-guard-check/run.sh` | passed |

`npm run dev:owner-test` in `worker/` runs the owner Worker locally (`wrangler dev`). With no key
it reports AI as unavailable; never give it a real key on a shared machine.
