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

## Blocker (reported to ChatGPT on PR #23)

The reviewed Worker config turns off the free `workers.dev` address and names no custom domain, so a
deploy would have no address. Either:
- **A. Free:** ChatGPT changes one line (`workers_dev = true`), reviewed, and Cloudflare Access protects
  the `workers.dev` address.
- **B. Own domain:** Luis uses a domain he has (or buys, about $10–15 a year) on Cloudflare. No code
  change.

## Steps

| # | Step | Who | Needs |
| --- | --- | --- | --- |
| 1 | Choose the address (A or B). For A, ChatGPT commits the one-line change; Claude and Cowork recheck that commit | **Luis**, ChatGPT, Claude, Cowork | Luis's choice |
| 2 | Choose how the Worker is uploaded. Recommended: Claude uploads it from its cloud session with a Cloudflare API token that Luis creates (permission "Workers Scripts: Edit" on his account only, expiring in 7 days) and enters in the secure form Claude's session shows him. Claude never sees the value. Alternative: Luis runs the commands on his own computer | **Luis** | Credential creation |
| 3 | **Go for deployment** of the exact commit, with voice **off** (`VOICE_ENABLED=false`, so no paid call is possible) | **Luis** | Deployment approval |
| 4 | Upload: `npm run build:voice-owner`, then from `worker/`: `npx wrangler deploy -c wrangler.voice-owner.toml --var OWNER_ORIGIN:<address> --var TRIAL_ID:owner-trial-1` (plus `--domain <host>` for B) | Claude | Step 3 |
| 5 | Cloudflare Access: in the Cloudflare dashboard, Workers & Pages → `stockpilot-owner-voice` → **Access** → **Protect this Worker behind Access** → **All traffic**; policy: Luis's email address only. (For B, a self-hosted Access application on the domain does the same) | Cowork in Luis's browser, with his OK | Step 4 |
| 6 | Check signed out: the page, `/voice/status` and `/voice/session` all redirect to the Cloudflare Access sign-in. If any doesn't, stop | Claude | Step 5 |
| 7 | OpenAI, in a **new project** only for this trial: Project settings → Limits → Spend → monthly limit **$5** with **Enforce a hard limit** on; billing with a small prepaid balance (minimum $5) and **auto recharge off**; then create one project API key. If the hard limit isn't available, stop and report | **Luis** (Cowork can guide) | Payment details, account access |
| 8 | Worker secrets, in Cloudflare: `stockpilot-owner-voice` → Settings → Variables and Secrets → Add → type **Secret**: `OPENAI_API_KEY` = the new key; `VOICE_PASS` = 64 random lowercase hexadecimal characters (on a Mac: `openssl rand -hex 32`). Keep the pass in his password manager to paste on the iPhone | **Luis** (Cowork can guide) | Credentials |
| 9 | **Go for paid use:** one call, about $0.25 | **Luis** | Spending approval |
| 10 | Turn voice on: the same deploy command plus `--var VOICE_ENABLED:true`. Signed in, the page then says "Voice available" | Claude; Cowork checks signed in | Step 9 |
| 11 | The call on the iPhone (below) | **Luis** | — |
| 12 | Afterwards: Claude turns voice off again (deploy with `VOICE_ENABLED=false`). **At least 6 minutes after the call started**, Luis revokes the OpenAI key (the server's cutoff needs it until then) and deletes the Cloudflare API token. Cowork reads the OpenAI usage for the project. Claude records the results | Claude, **Luis**, Cowork | — |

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
