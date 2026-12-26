# StockPilot owner voice trial

Development branch `codex/owner-live-voice` based on `codex/voice-followups` at `4bdb23e`.
This is a separate prototype using StockPilot's calculations and inventory actions.
The regular app, private beta, scanner and Claude owner experiment keep their own entry points.
The checked-in Worker has no public route, no owner origin and voice disabled.

## Independent checks with zero provider calls

Use Node 22 or later with the repository dependencies installed in both directories.
Run from the project root on the exact PR commit.

```sh
npm run build:voice-owner
npx vitest run src/ownerVoice
npm --prefix worker run typecheck
npm --prefix worker test
(cd worker && node scripts/voice-trial.mjs)
npx playwright test -c voice-lab/playwright.config.ts --workers=1
```

The last command requires Playwright Chromium. The local runtime check uses the
Miniflare and esbuild dependencies in the pinned Wrangler installation. It replaces
outbound requests with a stub. Browser tests simulate microphone access, WebRTC and
model events. No key, owner pass, account, external server or real inventory needed.

For a manual look, run `npx vite preview voice-lab --outDir ../dist-voice-owner`
and open its local URL. Live voice must be off. Try the local example. A 30-unit
purchase for $500 with five broken units and a 13% fee should show a $45.98 minimum
for the other 25 to reach $500 profit before shipping. The draft still has 30.
Review and confirm the demo purchase, then reload. Only the original demo stock
should remain. The sample dialogue is scripted to demonstrate the math.

## Review before any live trial

Claude Code should check the same commit that Cowork retests. Inspect the API
contract, trial admission, capture shutdown, tool validation, stale replies after
interruptions, and separation from saved records. No merge, invitation or deploy in
this step. Any change needs fresh review and retest.

- Browser microphone audio goes to OpenAI over WebRTC only after the owner starts
  a paid test. Conversation context and demo tool results can reach the delegated
  model. Never speak sensitive details. There is no camera or persistent transcript
  in this app. Provider data handling is separate.
- The dedicated Worker exchanges a browser offer for a session. Only the SDP answer
  goes back. Keep the OpenAI project key on the server. Never enter it into the trial
  pass box, commit it, log it or send it in chat.
- GPT-Live handles speech. The delegated Responses model can query demo stock,
  prepare a purchase or sale for today in USD, or compare resale scenarios. The app
  checks structured inputs and computes results. No model tool confirms a draft.
  End the call, then review and manually confirm to change only in-memory demo stock.
  Review is essential because the model can still misunderstand speech.
- The trial allows a single session creation attempt per approved trial ID, even if
  the provider fails. No automatic retry. The browser requests closure after three
  minutes or on exit. This timer is **not a provider spending cap**. A connected
  client can issue further commands and duration and delegated model charges can vary.
  Disabling new sessions does not terminate an existing one.

## Owner decisions still required

1. Before any upload, get approval for the exact commit and a dedicated HTTPS
   address protected by a Luis-only Cloudflare Access policy. Keep all alternative
   addresses disabled. Use only `worker/wrangler.voice-owner.toml` for this Worker.
   Do not reuse the scanner configuration. Verify unauthenticated requests are
   blocked on the page and both voice routes before adding credentials.
2. Confirm model access, billing and acceptable exposure separately with Luis.
   If a hard dollar ceiling is required, first implement and verify server-enforced
   session controls. The scanner's Anthropic budget does not apply to this trial.
   Luis sets a dedicated project key as the Worker secret `OPENAI_API_KEY` and an
   independent random 32-byte pass encoded as 64 lowercase hexadecimal characters
   as `VOICE_PASS`. Never put either in a Vite variable. Rotate the pass for a new trial.
3. Keep `VOICE_ENABLED` false until Luis authorizes paid use. Only after that approval,
   the configuration needs the exact `OWNER_ORIGIN` without a trailing slash, a unique
   `TRIAL_ID` and `VOICE_ENABLED=true`. Changing the ID opens a new allowance.
   Do not start another trial without approval. Turn off admission after testing.
4. On iPhone Safari, check that the microphone opens only on request, interrupt an
   answer, correct a quantity and ask about a selling price without changing the
   draft. Try “make it 25” without a clear unit and expect a clarification. Try selling
   ten desk lamps when six are available, then correct it to two. Verify every figure
   in review. Check speaker echo, backgrounding, VoiceOver, Home Screen, termination
   and actual usage. Report discrepancies without audio, keys or personal data.

Provider references: [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc),
[delegation](https://developers.openai.com/api/docs/guides/live-delegation) and
[session events](https://developers.openai.com/api/docs/guides/live-conversations).
