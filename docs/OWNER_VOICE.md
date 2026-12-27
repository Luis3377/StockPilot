# StockPilot owner voice trial

Development branch `codex/owner-live-voice` including `codex/voice-followups` at `f2c84b9`.
This is a separate prototype using StockPilot's calculations and inventory actions.
The regular app, private beta, scanner and Claude owner experiment keep their own entry points.
The trial uses one `workers.dev` address. With the checked-in empty owner origin
the Worker refuses every request, including the page. Voice defaults to off.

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

Check the regression cases in `src/ownerVoice/demo.test.ts`. With a controller
purchase pending, a lamp sale must leave the purchase available for review,
even if the sale quantity is zero. An invalid quantity on that same purchase
blocks confirmation until corrected or discarded. To correct a misheard name,
use `rename_purchase` with the current and corrected names. It changes only
the pending purchase name. A different transaction requires confirmation or
discard first. A repeat of the same item and direction is treated as a correction.
A $10 desk lamp with $5 desired profit and no expenses should target $15. Use
the inventory SKU for a stock target and `DRAFT` for the whole pending lot.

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
- The page can send only `response.item.create`, `response.create` and
  `session.close` over the data channel. The Worker excludes `session.update`.
  Each delegated response uses the default service tier, low reasoning effort
  and a 1,000-token output limit. The browser permits four tool rounds in a row
  and twelve across the call. A completed response without tools resets only
  the consecutive count. Before running an excess round, the page stops the
  microphone and requests closure. These client limits do not enforce a spending cap.
- Each approved trial ID permits one session creation attempt, including failures.
  The browser closes on exit or after three minutes. Independently, before returning
  the SDP answer the Worker stores the provider session ID and arms a Durable Object
  alarm due three minutes from the creation request. A missing ID or scheduling
  failure prevents connection. With a known ID, a failed setup attempts immediate closure.
- At the deadline the Worker attaches to that session, sends `session.close` and waits
  for `session.closed`. The sideband can replay recent audio and transcript events. The
  Worker ignores those events and keeps no recording. It retries failed shutdowns,
  including after new sessions are disabled. It removes the stored session ID after
  confirmation or the last retry and keeps the admission flag and shutdown status.
  An already-ended session may no longer accept an attachment. Treat unconfirmed
  closure as unresolved until provider usage is checked. Keep credentials available
  for shutdown. Never retry by issuing another session.
- The alarm is a best-effort time limit. Delivery, network, shutdown and billing
  delays can extend charges. Delegated requests are billed separately. Keep this
  experiment out of the zero-budget beta.

## Owner decisions still required

1. Luis chose the free address `https://stockpilot-owner-voice.<subdomain>.workers.dev`.
   Get his approval for the exact commit before each upload. Only use
   `worker/wrangler.voice-owner.toml`. Keep preview URLs disabled.
   - First upload with voice off, `OWNER_ORIGIN` empty and no secrets. Verify
     that even the page returns 403. Stop if any content is accessible.
   - With Luis's approval, enable Worker-level Cloudflare Access using
     **Protect this Worker behind Access** → **All traffic**. Use a separate
     Luis-only policy. Never reuse the beta tester policy.
   - Signed out, verify that the page, `/voice/status` and `/voice/session`
     all redirect to Access sign-in. Stop if any check fails.
   - Only then set `OWNER_ORIGIN` to the exact HTTPS origin above with the
     actual subdomain and no trailing slash. Leave voice off and repeat the
     signed-out checks. Luis should sign in on Safari and try the local example
     before adding any secrets. Paid activation requires separate approval.
2. Confirm model access, billing and acceptable exposure separately with Luis.
   Before a paid trial, verify the dedicated project's monthly limit has **Enforce
   a hard limit** enabled at the owner-approved amount. An alert alone allows
   continued requests. Verify a small prepaid balance with automatic recharge
   disabled. If either control is unavailable, leave voice off and report the gap.
   Billing enforcement can lag and prepaid balances can go negative. The scanner's
   Anthropic budget is separate. No purchases or account changes during review.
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

## API checks

The [Live session creation reference](https://developers.openai.com/api/reference/resources/live/methods/create)
places `allowed_client_events` under `session.client.data_channel`. The fields
`parallel_tool_calls`, `max_output_tokens`, `reasoning.effort` and `service_tier`
belong under `session.delegation.responses`, with `strict` on each function tool.
The Worker sets `session.store` to false for session forking and recording download.
The reference lists no separate delegated `store` field. This setting alone
does not guarantee zero data retention. The [server controls guide](https://developers.openai.com/api/docs/guides/voice-server-controls)
documents closing over the [sideband](https://developers.openai.com/api/reference/resources/live/sideband-websocket).
See also [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc),
[delegation](https://developers.openai.com/api/docs/guides/live-delegation),
[project spend enforcement](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform),
[prepaid billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing)
and [Cloudflare alarm retries](https://developers.cloudflare.com/durable-objects/api/alarms/).
These contracts were checked against documentation and mocks only.
