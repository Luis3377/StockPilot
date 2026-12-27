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
| 4 | ~~First upload, stage `closed`~~ Done (2026-12-27): run 52044367185, approved by Luis. Voice `false`, address and trial ID empty; secrets masked, nothing identifying in the public log | — | — |
| 5 | ~~Cloudflare Access~~ Done before the upload (Cowork with Luis, 2026-12-27): Worker-level Access on `stockpilot-owner-voice`, **All traffic**, one new policy "StockPilot owner voice - Luis only" (exact email rule, not the beta policy), 24-hour session | — | — |
| 6 | ~~Signed-out checks~~ Pass after `closed` and after `origin`: the page, an asset, `/voice/status` and `/voice/session` all 302 to the Access sign-in; previews off; scanner, beta and production unchanged | — | — |
| 6a | ~~Second upload, stage `origin`~~ Done (2026-12-27): run 52045651475, approved by Luis. Cloudflare reports voice `false`, the address exactly the Worker's own, trial `owner-trial-1`, no secrets. (Luis skipped the local example: his first test is the real call) | — | — |
| 7 | ~~OpenAI project, limit and key~~ Done by Luis (2026-12-27) | — | — |
| 8 | ~~Worker secrets~~ Done by Luis: `OPENAI_API_KEY` and `VOICE_PASS` saved as type Secret (Cowork checked) | — | — |
| 9 | ~~Go for paid use~~ Luis, 8:50 PM Central, Dec 26: one owner-only trial of up to three minutes; no further paid calls without his approval | — | — |
| 10 | ~~Stage `live`~~ Done: run 52046898654, approved by Luis. Cloudflare reported voice `true`, the same address and trial ID, both secrets present; signed out, everything redirected to the Access sign-in. Claude sent nothing to `/voice/session` | — | — |
| 11 | ~~The call~~ Done: Luis made his one call on the iPhone and said it went very well (9:32 PM Central, Dec 26). His acceptance notes: below, when he gives them | **Luis** | — |
| 12 | Afterwards: ~~voice off~~ done, stage `off` (run 52051222308, approved by Luis, finished 03:38 UTC): voice `false`, secrets, trial ID and trial store untouched, signed-out checks pass. Still to do: Cowork reads the actual usage and cost; Luis revokes the OpenAI key (safe now: more than 6 minutes after the call started) and deletes both 7-day Cloudflare tokens (Claude's environment and GitHub) | Cowork, **Luis** | — |

The trial pass works **once**. If the call fails after it starts (for example no sound), another try
needs Luis's approval, a new `TRIAL_ID` and a new `VOICE_PASS`.

## Second test (draft for Cowork's review; not approved)

Luis plans one more test before Monday, possibly with new features. Nothing below happens without his
explicit yes. The first trial cost **$0.09** (OpenAI, read by Cowork; figures may still lag).

**Why a new trial ID is needed.** The Worker's one-call flag lives in a store named
`'owner:' + TRIAL_ID` (`worker/src/voiceOwner.ts`). `owner-trial-1` is used, so another call needs a new
ID. A new ID gives exactly one new call.

**How the workflow takes them (drafted on `claude/rc4-voice-docs`).** `REVIEWED_COMMIT` and `TRIAL_ID` are
two lines at the top of `.github/workflows/deploy-owner-voice.yml`. A second test changes those two lines
and nothing else, and Cowork reviews that diff. Every stage commit message must then be exactly
`Owner voice stage: <stage>, trial <TRIAL_ID>, app <first 7 characters of REVIEWED_COMMIT>`. It is the
run's name, so when Luis approves he sees the stage, the trial and the code. The run refuses a mismatch,
a malformed trial ID (`owner-trial-<number>`) or a commit that isn't 40 hex characters.

| # | Step | Who | Needs |
| --- | --- | --- | --- |
| A | ChatGPT commits the features on PR #23 (new commit X) | ChatGPT | Luis's feature list |
| B | Claude and Cowork review X: owner-voice, app and Worker tests, the local call rehearsals, the deploy dry run, no owner code in the beta or regular builds, and any change to `worker/wrangler.voice-owner.toml` (bindings, migrations) | Claude, Cowork | A |
| C | Claude changes the two lines: `REVIEWED_COMMIT` = X, `TRIAL_ID` = `owner-trial-2`; Cowork reviews the diff | Claude, Cowork | B |
| D | **Luis's explicit go** for one more paid call of up to three minutes | **Luis** | C |
| E | Claude pushes to `claude/owner-voice-deploy`, in one push: a commit bringing the reviewed workflow byte for byte, then `Owner voice stage: origin, trial owner-trial-2, app <X>`. One run: new code, voice off | Claude pushes; **Luis approves the run** | D |
| F | Signed-out checks; Cowork checks signed in that the page says voice off | Claude, Cowork | E |
| G | `Owner voice stage: live, trial owner-trial-2, app <X>`, then the call, then `off` | Claude pushes; **Luis approves each run** | F, and D covers it |
| H | Afterwards: usage and cost, then revoke the key and delete both Cloudflare tokens (they expire 2027-01-03 anyway) | Cowork, **Luis** | G |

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
