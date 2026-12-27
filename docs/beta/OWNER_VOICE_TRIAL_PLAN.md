# Owner-only live voice trial: plan and handoff

One three-minute spoken conversation with StockPilot through OpenAI's GPT-Live, for Luis only, on
fictional inventory. Code: PR #23, `codex/owner-live-voice` @ `02d9c94` (reviewed by Claude Code and
Cowork). Reference: `docs/OWNER_VOICE.md` on that branch. Production and the private beta are not
touched by any step here.

**Nothing in this plan has been done yet.** Each step marked **Luis** needs his own authorization,
account access, credentials or payment details. Never paste a key, token or pass into a chat, a
commit or a GitHub comment. The repository is public.

## What was checked before asking Luis (2026-12-27, Claude Code)

- **It is a real two-way voice conversation:**
  - The page sends the microphone to OpenAI over WebRTC and plays OpenAI's generated voice (default
    voice `marin`) from the returned audio track.
  - The microphone stays open while the AI talks, so he can interrupt.
  - It keeps listening after each answer.
  - Questions about stock, sales, corrections and what-ifs go to the delegated model, which calls
    StockPilot's own calculations (`addItem`, `recordSale`, `computeSale`, the cent-exact money
    functions).
  - Nothing is saved until he presses Review and Confirm after the call, and then only in the demo.
- **Against OpenAI's current docs:** `gpt-live-1.2` and `gpt-6-luna` are listed. The WebRTC set-up,
  the data channel, the delegated tool loop and every session setting match. Price: $0.05 a minute of
  active voice, and `gpt-6-luna` at $0.10 / $0.50 per million tokens. One three-minute call is about
  **$0.15–$0.25**.
- **Local rehearsal:**
  - The real Worker code ran with real WebRTC in Chromium, and a stand-in for OpenAI answered.
    Nothing left the machine.
  - Two runs, 21/21 and 22/22 checks: voice plays, microphone streams during playback, StockPilot's
    figures, draft unsaved until confirmed, only the three allowed events sent, a second call refused,
    End call and the server's own cutoff both end the call, nothing stored in the browser.
  - `wrangler deploy --dry-run` passes.
- **Cost controls unchanged:** one call per trial ID, the server cutoff at 3 minutes with retries,
  the page's own 3-minute timer, 4 tool rounds in a row and 12 a call, three allowed page events,
  1,000 output tokens, low reasoning, default tier, `store: false`.
- **Not testable here:** Safari on iPhone and OpenAI itself. The trial is the test.

## Address: the free `workers.dev` address (Luis's decision, 2026-12-27)

The reviewed Worker config turned off the free `workers.dev` address and named no custom domain, so a
deploy would have had no address. Luis chose **option A**: `https://stockpilot-owner-voice.<subdomain>.workers.dev`,
behind Cloudflare Access with only him authorized, isolated from production and the beta. ChatGPT has been
asked on PR #23 to commit the one-line change (`workers_dev = true`, `preview_urls` stays `false`) and the
matching line in `docs/OWNER_VOICE.md`. Claude checked the change with `wrangler deploy --dry-run`: it
passes. Claude and Cowork recheck ChatGPT's commit before Luis's go.

## Steps

| # | Step | Who | Needs |
| --- | --- | --- | --- |
| 1 | ~~Choose the address~~ Done: A, `workers.dev`. ChatGPT's commit **`cca26b3`**: Claude passed it, CI green, Cowork passed it (2026-12-27) | — | — |
| 2 | **Upload route (changed 2026-12-27).** The upload from Claude's cloud session failed safely: it left only an empty `stockpilot-owner-voice` entry (no code, no secrets, address and previews off; the address answers 404), not "nothing" as first reported: its network proxy replaces the `Authorization` header on every request to `api.cloudflare.com` with the saved token, and wrangler sends the page files with a short-lived upload token in that header, so Cloudflare answers 401. New route, like the beta: the workflow `.github/workflows/deploy-owner-voice.yml` builds and tests exactly `cca26b3` on GitHub, then uploads from a new GitHub environment **`owner-voice`** that only Luis approves. Setup (Luis, with Cowork): Settings → Environments → New environment `owner-voice` → Required reviewers: Luis3377; Deployment branches: Selected branches, add `claude/owner-voice-deploy`; environment secrets `CLOUDFLARE_API_TOKEN` (a new token: Workers Scripts Edit + Account Settings Read, his account, 7 days), `CLOUDFLARE_ACCOUNT_ID`, `OWNER_VOICE_ORIGIN` (`https://stockpilot-owner-voice.<subdomain>.workers.dev`, subdomain from Workers & Pages → Account details). The token in Claude's environment stays for read-only checks and is deleted after the trial Cowork reviewed the workflow at `1753898` and passed it (2026-12-27). Cowork sets up the environment with Luis: protections first (required reviewer Luis3377, only `claude/owner-voice-deploy`, no admin bypass, self-review allowed because pushes show as his account), then the secrets; Luis creates and pastes the token himself | Luis, Cowork | Luis's OK for the new route |
| 3 | ~~Go for deployment~~ Done: Luis approved the voice-off upload of `cca26b3` once Cowork passes it (2026-12-27). Each upload is a push by Claude to `claude/owner-voice-deploy` changing only `owner-voice-stage`, with the commit message exactly `Owner voice stage: <stage>` (the run's name; the run refuses a mismatch), then Luis approves the run on GitHub. Cowork reviews the workflow before Luis is asked to set it up | — | — |
| 4 | First upload, stage `closed` (voice off, page address empty, no secrets). Access is already on (step 5), so signed out, the page, an asset, `/voice/status` and `/voice/session` must all **redirect to the Access sign-in**; a plain 200 or 403 from the Worker means stop | Claude pushes; **Luis approves the run** | Steps 2–3 |
| 5 | ~~Cloudflare Access~~ Done before the upload (Cowork with Luis, 2026-12-27): Worker-level Access on `stockpilot-owner-voice`, **All traffic**, one new policy "StockPilot owner voice - Luis only" (exact email rule, not the beta policy), 24-hour session | — | — |
| 6 | Check signed out: the page, `/voice/status` and `/voice/session` all redirect to the Cloudflare Access sign-in; preview URLs stay off. If any doesn't, stop | Claude | Step 5 |
| 6a | Second upload, stage `origin` (voice still off, page address set); Claude repeats the signed-out checks. (Luis skips the local example on his iPhone: his first test is the real call, 2026-12-27) | Claude pushes; **Luis approves the run** | Step 6 |
| 7 | OpenAI, in a **new project** only for this trial: Project settings → Limits → Spend → monthly limit **$5** with **Enforce a hard limit** on; billing with a small prepaid balance (minimum $5) and **auto recharge off**; then create one project API key. If the hard limit isn't available, stop and report | **Luis** (Cowork can guide) | Payment details, account access |
| 8 | Worker secrets, in Cloudflare: `stockpilot-owner-voice` → Settings → Variables and Secrets → Add → type **Secret**: `OPENAI_API_KEY` = the new key; `VOICE_PASS` = 64 random lowercase hexadecimal characters (on a Mac: `openssl rand -hex 32`). Keep the pass in his password manager to paste on the iPhone | **Luis** (Cowork can guide) | Credentials |
| 9 | **Go for paid use:** one call, about $0.25 | **Luis** | Spending approval |
| 10 | Third upload, stage `live` (voice on). Signed in, the page then says "Voice available" | Claude pushes; **Luis approves the run**; Cowork checks signed in | Step 9 |
| 11 | The call on the iPhone (below) | **Luis** | — |
| 12 | Afterwards: Claude turns voice off again (stage `off`, Luis approves the run). **At least 6 minutes after the call started**, Luis revokes the OpenAI key (the server's cutoff needs it until then) and deletes the Cloudflare API token. Cowork reads the OpenAI usage for the project. Claude records the results | Claude, **Luis**, Cowork | — |

The trial pass works **once**. If the call fails after it starts (for example no sound), another try
needs Luis's approval, a new `TRIAL_ID` and a new `VOICE_PASS`.

## The call (iPhone, Safari)

Before: open the page in Safari and sign in through Cloudflare Access. Turn the volume up and the
silent switch off. Keep the screen on and Safari in front: locking the phone or switching apps ends
the call (cost safety). Have the pass ready to paste.

Press **Start paid test** after pasting the pass, and allow the microphone. Then just talk. A suggested
order, covering every acceptance point in one call (one sale draft per call):

1. "Hi, what do I have in stock?" Expect: 6 desk lamps at $10, 4 game controllers at $15.
2. "I sold two desk lamps for twenty-five dollars each, with a thirteen percent fee."
3. While it answers, interrupt: "Wait, sorry, it was three lamps."
4. "What if I'd sold them for thirty each?"
5. "What price do I need on the other three to make forty dollars profit?"
6. "What fee did I tell you?"
7. End the call, or let the 3-minute timer end it. Then **Review draft** → check → **Confirm demo
   sale** or **Discard**.

Expected figures (from StockPilot's own code, 13% fee, no shipping):

| Step | Revenue | Fees | Item cost | Profit |
| --- | --- | --- | --- | --- |
| 2 lamps at $25 (before the correction) | $50.00 | $6.50 | $20.00 | $23.50 |
| **3 lamps at $25 (the draft)** | **$75.00** | **$9.75** | **$30.00** | **$35.25** |
| What if 3 at $30 (estimate only, draft unchanged) | $90.00 | $11.70 | $30.00 | $48.30 |
| Target: 3 lamps, $40 profit | $26.82 each ($80.46) | $10.46 | $30.00 | $40.00 |

## Acceptance (Luis fills in after the call)

| Point | Result |
| --- | --- |
| I can hear the AI speaking naturally | |
| I can speak normally without memorizing commands | |
| It remembers earlier parts of the conversation (step 6) | |
| I can interrupt it while it speaks (step 3) | |
| It listens for my next answer without pressing anything | |
| It understands the correction and the what-if (steps 3–5) | |
| Its figures match the table above (StockPilot's calculations) | |
| Nothing was saved until I confirmed | |
| It works on my iPhone in Safari | |

Also note: did the voice come from the loudspeaker at a normal volume? Did it hear itself (echo)?
Did background noise interrupt it? The microphone uses echo cancellation, but this was not testable
without a real iPhone.
