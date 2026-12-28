# QA results

What was tested, how, and the outcome. Newest first. Defects found are filed in `BUG_TRACKER.md`.

Environment for automated runs (cloud session): Linux, 4 CPUs, Node 22.23, Playwright 1.63,
Chromium 1243. Projects: `desktop` (1366×900) and `mobile` (iPhone 13 profile on Chromium, touch).

## 2026-12-28 — `claude/ask-results` @ `85e4dc4`: results type, new lookups, call budget (not deployed)

| Check | Result |
| --- | --- |
| App unit tests | 971 passed (952 before; 17 new for results and lookups, 2 more for the call budget) |
| Worker unit tests and typecheck | 308 passed (1 new instructions test, voice instructions pinned) |
| Typecheck (`tsc -b`) | Pass. My first commit's test had a settings field that doesn't exist (`salesEnabled`); fixed in `85e4dc4` |
| Ask, voice, continuity and attachments browser specs, desktop + iPhone 13 | 187 passed, 1 skipped, 0 failed |
| Owner rehearsal, every stage, real Worker bundle, fake OpenAI | All PASS, continuity included |
| Demo checks | `stock_list` out lists all 6 out-of-stock items (1 has an alert level). `profit_summary` this month: $540.47, the same as `get_figures`; +$348.60 against the same days last month |

## 2026-12-28 — Stage continuity prepared on `59e783a` (not pushed to the deploy branch)

- **The stage commit:** `claude/ask-owner-continuity` @ `70b29c0`, "Ask owner stage: continuity,
  app 59e783a", on top of the live deploy branch `f3330ef`. Pushing that branch started only CI. The
  upload workflow runs only on a push to `claude/ask-owner-deploy`.

| Check | Result |
| --- | --- |
| Full browser suite on `59e783a`, desktop + iPhone 13 | 726 passed, 22 skipped, 0 failed, 0 flaky (23 min) |
| `npm run check` on `59e783a` | Pass |
| The workflow's build checks on the owner build: AI client present, no test-only hooks, inline script matches the Worker's policy | Pass |
| The workflow's config checks on `59e783a`: Worker name, AI off, real records off, attachments and continuity not on in the config | Pass |
| Rehearsal (`scripts/ask-owner-rehearsal`, `claude/ai-next` @ `a8e79f0`, scripts only): stages closed, off, chat and voice as before | All PASS: voice calls, two tabs, phone locked, server cutoff at 65 s, nothing held |
| Rehearsal, new stage continuity | PASS. Status shows chat, voice and continuity on, attachments off and consent `2027-01-v2`. The owner agrees once to the v2 text. The typed exchange goes into the call in the contract's wording ("typed in the chat"). The call's captions and draft come back with the next typed question, through the bundled Worker ("spoken in a call"), and each only after Include. Uploads are refused. No unexpected request |

## 2026-12-28 — `claude/ai-next` @ `59e783a`: attachments preparation merged, cost and restock fixes (not uploaded)

ChatGPT's `codex/ai-attachments-owner` @ `36a1620` reviewed and merged on `9191b3f` (clean), then
SP-065, SP-066 and a continuity consent rule. Attachments and continuity both stay off unless their
switches are set.

| Check | Result |
| --- | --- |
| Review of `36a1620` | Agree. The hostname check is gone. Uploads need the server's `features.attachments`, consent `2027-01-v3`, a user scope and valid limits. Status is rechecked before the picker opens and before each upload (no file bytes). Any failure closes the picker. The Worker refuses extraction without v3, and outside demo records even if real records are allowed elsewhere |
| Continuity on, attachments off, consent `2027-01-v2` | Works: `continuity.spec.ts` against the real Worker, both projects. The Worker now also reports continuity on only with v2 or v3 (`59e783a`) |
| Typecheck (app, e2e, Worker and its tests) | Pass |
| Unit: app / Worker | 952 / 307 passed |
| `continuity`, `ask-gateway`, `attachments`, `insights`, `ask-ai`, `ask-voice`, `ask`, both projects | 193 passed, 1 skipped, 0 failed |

**Stage chat's cost (968 micros on the ledger, $0.00097 on OpenAI's usage page, 895 by Cowork's
formula):**
- **What the deployed ledger does:** `80cd568` charges each OpenAI call from that call's own usage
  report, rounded up to a whole micro: plain input at $0.10 a million, cached at $0.01, output
  (reasoning included) at $0.50. It has no cache-write term and adds nothing else.
- **Why rounding doesn't explain the gap:** each tool round is a separate call, so six questions
  are more than six calls. Still, rounding adds under a micro per call, and 73 micros would take
  more than 73 calls.
- **Where the gap must be:** the per-call reports add up to different token figures from the totals
  behind 895. 811 cached tokens the ledger didn't see would explain it, as would 146 reasoning
  tokens counted as output.
- **The cache-write premium:** 2,917 tokens × $0.025 a million is 72.9 micros, the same size as the
  gap. But the deployed ledger has no such term, so totals alone can't say whether that's chance.
- **How to settle it:** the Worker's logs (Workers Logs is on) have one line per call with input
  tokens, output tokens and cost. Each line's implied cached tokens are
  (input × 0.1 + output × 0.5 − cost) ÷ 0.09, give or take rounding. From the next reviewed app,
  each line also carries cached, cache-write and reasoning tokens.

## 2026-12-28 — Owner-only AI test, stage voice: uploaded

Luis's go (8:28 PM CT, relayed by Cowork) covers live voice for him only, demo inventory, 5 minutes a
day and 15 a month. `claude/ask-owner-deploy` @ `f3330ef` ("Ask owner stage: voice, app 80cd568")
changes only the stage file. Run 52210294210: build passed, Luis approved, upload succeeded. The log
shows all six secrets set and "Stage voice: AI chat ON and voice ON, 5 minutes a day and 15 a month
(paid)" on app `80cd568`. Cowork's checks after the upload are in `docs/OWNER_STAGE_VOICE.md`.

## 2026-12-28 — Continuity candidate `claude/ai-next` @ `0f7adb9` (not uploaded)

ChatGPT's browser side (`codex/ai-continuity` @ `1b98f33`) merged with the gateway's side
(`claude/ai-core` @ `2bfe381`) and the price-paid guard (`claude/price-paid` @ `9784da9`), all merges
clean. ChatGPT's test fixture stood in for the server (it expanded quotes itself and faked
`userScope`); on this branch the real Worker checks and formats every quote, with continuity on and
consent `2027-01-v2`, and "another user" signs in a second real person.

| Check | Result |
| --- | --- |
| Typecheck (app, e2e, Worker and its tests) | Pass |
| Unit: app / Worker | 946 / 302 passed |
| Full browser suite on `4c2de7e`, desktop + iPhone 13 | 701 passed, 22 skipped, 1 flaky (restore drill, desktop, passed on retry: SP-064, fixed since) |
| After `2bfe381` and the two test commits: `continuity`, `ask-gateway`, `attachments`, `restore-drill`, `version-guard`, both projects | 90 passed, no retries |
| New: a call's draft reaches the typed chat when its reply was cut off (SP-062) | Pass; fails with the gateway's old rule put back |
| Restore drill stress, 4 workers, no retries (SP-064) | 16/16 desktop, 8/8 phone |
| Browser `quote.ts` vs the gateway's shared examples | Differs in two wordings and on control characters (SP-063). ChatGPT's fix, as a tested diff: all examples match, 39 tests pass |

## 2026-12-28 — Owner-only AI test, stage chat: uploaded

Luis approved run 52204442515 (`claude/ask-owner-deploy` @ `c9c2c10`, app `80cd568`). Its log: all six
secrets set (names only), "Stage chat: AI chat ON (paid), voice 0 minutes", Worker uploaded with voice
minutes 0. Cowork's browser check is next.

## 2026-12-28 — Price-paid database guard and receipt fields in backups (`claude/price-paid` @ `9784da9`)

Built at Cowork's request, on the branch only (`docs/PRICE_PAID_GUARD.md`). Disposable data only.

| Check | Result |
| --- | --- |
| Unit: `src/data/pricePaidGuard.test.ts` (12) | Pass. Tests 1 to 7 of the proposal, plus document fields and a save through the app |
| Unit: whole suite, typecheck, build | Pass, 878 tests |
| Real browsers vs `12e628e` (`scripts/price-paid-guard-check/run.sh`) | **17/17.** Older tab shows "updated in another tab"; database at 3 with the lot; a second tab of this build follows and keeps saving; the older build reloaded or opened later says "saved by a newer version"; a profile without price paid stays at 2 and opens in the older build. The older tab logs "connection is closing" after letting go (its tab-sync listener; harmless, fixed in this build) |
| Version guard vs `281d57b` (`scripts/version-guard-check/run.sh`) | Pass (its "newer version" is now 4) |
| Upgrade check (`scripts/upgrade-check/run.sh`) | Pass, no differences |
| Full browser suite, desktop + iPhone 13 | 569 passed, 0 failed, 21 skipped, no retries (19.2 min, on `df0e963`; `9784da9` then changed only how the database is reopened, and the two-tab check passed again on it) |
| Trial merge into `codex/ai-full` @ `93fd13f` | Clean. 940 unit tests pass. An equal-split receipt lot made through the real review path makes a version-2 backup; `12e628e` refuses it ("newer version") and still opens its own backups. Browser specs: `attachments`, `lots`, `restore-drill`, `version-guard` and `ask-gateway`, desktop + iPhone 13: 90 passed, no retries (the receipt save in the AI build is the first save that raises the database) |

## 2026-12-28 — Continuity server side (`claude/ai-core` @ `dda4b3d`)

Contract §12, switched off. `worker/test/gateway-continuity.test.ts`: 23 tests with a fake OpenAI,
covering tests 1 to 10 of §12.8 and the 13 shared vectors (`worker/test/fixtures/quote-vectors.json`).
All 292 Worker tests pass; Worker and app typechecks are clean. With the switch off, requests and
instructions are unchanged (test 1).

## 2026-12-28 — Owner-only AI test, stage closed: live (Cowork's check)

Run 52190274806 succeeded on its second try; the first stopped at the secrets check before
uploading anything, because Luis approved just before his Cloudflare token was saved. Cowork set the
Access secrets and verified build `80cd568-my6i0xvv`: signed out goes to Access sign-in; signed in as
Luis, status says enabled false and `not_configured`, chat answers 503, nothing spent, real records
off, voice 0 minutes, no OpenAI key set.

## 2026-12-27 — `codex/ai-full` @ `93fd13f` (ChatGPT): Claude's review

`93fd13f8e2040a2724b53d686367cda6d4d74898` merges, in one commit:
- `80cd568` (the owner-test candidate);
- `8563bfe` (`claude/ai-core`: the extract route and long lists);
- `ead75cc` (`claude/price-paid`);
- `ad3278e` (ChatGPT's receipt review).

The merge commit also changes 18 files itself (+424/−272 beyond a plain merge of its parents), so
those were read line by line. **Verdict: approve, for the owner-only test on demo records** as the
next candidate after `80cd568`. Not for the beta, and nothing deployed.

| Check | Result |
| --- | --- |
| Receipt screen uses only the price-paid engine | Yes. `receiptPlan` (`src/ai/attachments/costs.ts`) no longer splits anything: it builds a `LotInput` with `method`, each line's `pricePaid` (from `pricePaidForLine`) and `adjustedCost` for an edited row, and shows `previewLot`'s `splitCost` and `share`. Unbalanced edits are refused by the engine's `allocation` error. No `splitCents` left in the attachments code |
| What the person confirms is what is saved | Yes. Save stays disabled until a second engine preview matches every row on screen, cent for cent, and the costs add up to the receipt. Inside the commit, before any write, each saved line's method, quantity, price paid, cost and unit cost are checked against the review, else *"The costs changed. Review the receipt again before saving."* A document's lines can't be added, removed or re-counted in the lot form, so receipt prices can't land on the wrong line. Typed costs go through `parseMoneyInput` |
| Backup and restore, both ways | Scratch tests through the real review path (`decode`, `receiptDetails`, `lotInput`, `receiptPlan` with a cent moved, `createLot`, the document fields), then `createBackup`/`parseBackup`. A price-paid receipt lot is a version-2 backup and restores here identical, `sourceDocument` and `sourceIdentifier` included. Run in a `12e628e` checkout (the live beta), that backup is refused (*"newer version"*). A receipt with no prices (equal split) is version 1: the beta opens it with the same costs but **drops** `sourceDocument` and `sourceIdentifier` (note 1). A backup made by `12e628e` restores in `93fd13f` unchanged. The browser test pins $10 + $30 with $4 tax, $2 shipping and a $2 discount → $11 and $33, with and without a hand-set cent, and restores both an older backup and the new one |
| Extract route wiring | The client sends the contract's body to `POST /api/ai/attachments/extract`, and reads `notes.itemsOmitted` (the route always sends it; any line left out blocks the result) and the document allowance. The client only runs on a loopback address with demo records, the `attachments` feature on and current consent. The owner Worker sets no `AI_ATTACHMENTS_ENABLED`, so the route is off there (it needs `"true"`). The browser tests drive the real gateway handler (`e2e/localGateway.ts`) with a fake OpenAI |
| Long lists (from my notes) | `propose_purchase` now caps at 20 lines. A reply cut off at the token cap keeps the drafts already made and says "That list is too long for one reply. Send it in parts of 20 lines." (the gateway sends an empty `state`, the client checks it). A browser test covers it through the real gateway |
| Earlier review note 3 (`3d45795`) | Fixed: a `not_found` close after "End the other call" refreshes the status instead of failing |
| `npm run check` | Pass: 928 tests in 64 files, typecheck, build |
| Worker | Typecheck clean; 277 tests in 21 files |
| Browser, desktop + iPhone 13 | `attachments`, `ask-gateway`, `lots` and `restore-drill` specs: **86 passed**, no retries |
| Owner rehearsal (`scripts/ask-owner-rehearsal/run.sh`) | Passed (2.0 min): the same stages, calls and totals as on `80cd568` ($0.1126 spent, nothing held, 8 requests, 1 min 52 s of voice) |
| Builds, 19 markers | Public and beta: no AI marker (no `/api/ai/`, extract route, PDF reader, receipt screen, consent header, voice events), apart from the old "Chat history" string in 1 beta file. Owner AI build: all present, plus the PDF reader's 2 files. "By price paid" is in every build: it is the non-AI engine (note 2) |

Notes (none blocks the owner test):
1. **Older builds drop the document fields from a version-1 backup.** `backupVersionFor` counts only
   price-paid data, so a receipt lot split equally without prices, or an item from a photo, opens in
   the beta without `sourceDocument` (duplicate check) and `sourceIdentifier` (the reviewed barcode or
   SKU). The costs are unchanged. It matters only once attachments reach the beta. Either count these
   fields as version 2 or accept it, as for earlier fields.
2. **Price paid is in every build of this branch**, not only the AI one. It must not reach the beta
   before the database guard (`docs/PRICE_PAID_GUARD.md`, awaiting Luis).
3. Nit: the receipt total and discount use `Number()` after a strict format check that blocks
   anything else. Not a defect, but the house rule is `parseMoneyInput`.
4. Process: 424 lines of new code inside a merge commit are hard to review and to revert. Next time,
   commit fixes separately and merge without changes.
5. Before attachments can be tried at the owner's address, two things need Luis's separate go:
   - the client's loopback-only check must allow that address;
   - `AI_ATTACHMENTS_ENABLED` must be switched on.

## 2026-12-27 — Owner-only AI test, stage closed: run started, waiting for Luis's approval

Luis's go (5:39 PM CT, relayed by Cowork): *"Yes, I approve uploading 80cd568 with AI off to its own
private address, setting up the GitHub approval step, and restricting Cloudflare sign-in to my
email."* Paid AI, extra spending, real records and tester access still need his separate approval.

- `claude/ask-owner-deploy` @ `93303ca` = `80cd568` + one commit: `REVIEWED_COMMIT` pinned to
  `80cd5688ef7f7f7b1b04681f85e271eecdae16ff`, `ask-owner-stage` = `closed`. The commit message is
  exactly `Ask owner stage: closed, app 80cd568`, the line the workflow requires (no co-author
  lines, which would break that match). `claude/ask-owner` is unchanged at `80cd568`.
- Before the push, the workflow's own checks were run locally on `80cd568`:
  - the AI client is in the build, and no test hooks are;
  - the page's inline script matches the Worker's security policy;
  - the Worker is `stockpilot-ask-owner` with `AI_ENABLED = "false"` and voice at 0 minutes;
  - `wrangler deploy --dry-run` bundles it (103.6 KiB).
- Run [52190274806](https://github.com/Luis3377/StockPilot/actions/runs/52190274806): the build job
  passed. The upload job is **waiting for the `ask-owner` environment, reviewer Luis3377 only**.
  Claude doesn't approve it.

## 2026-12-27 — Owner-only AI test candidate `80cd568` (`claude/ask-owner`): Claude's verdict

`80cd5688ef7f7f7b1b04681f85e271eecdae16ff` = `72a2691` (Claude: one Worker for the app and the
gateway, the staged upload workflow, the fake-OpenAI rehearsal, the Access key fix `56cd36e`) +
ChatGPT's `codex/ai-polish` @ `ee61dda`. `72a2691` itself sits on ChatGPT's `3d45795` and `claude/ai-core`
@ `b139293`. `codex/ai-attachments` is left out, and so is the attachments route (`claude/ai-core` @ `b2d04e4`).
**Verdict: approve for the owner-only test on demo records.** Not for the beta. Nothing was
uploaded, and no environment, key or paid call was created. The branch stays frozen at `80cd568`.

| Check | Result |
| --- | --- |
| Review of `ee61dda` (all 8 files) | The consent dialog now says OpenAI may keep what is shared for up to 30 days (longer if the law requires). In the AI build only, **Erase all data** lists "all saved AI chats (excluded from backups)" and clears them with `clearThreads()`. It is enabled when only chats exist, and says so if clearing fails. Interrupt follows WebRTC audio levels from `getStats()`, sampled every 100 ms and stopped when the call ends. Without levels, Interrupt stays available until the person speaks. The phone layout gives captions more room next to drafts. New e2e tests: CO-01/CH-02, VX-01, VX-03 |
| `npm run check` | Pass: 890 tests in 60 files, typecheck, build |
| Worker typecheck and tests | Clean; 249 passed in 19 files |
| Real builds, 10 AI markers (`/api/ai/`, `voice/session`, `stockpilot.ask.demo`, `oai-events`, `X-StockPilot-Consent`, "Chat history", "Use AI for this demo", "up to 30 days", "saved AI chats", `audioLevel`) | Production: none. Beta: none, apart from "Chat history" in 1 file (the leftover string found in the `3d45795` review). Owner AI build: all present |
| Rehearsal (`scripts/ask-owner-rehearsal/run.sh`: the real Worker in Miniflare, fake OpenAI, iPhone 13 Chromium) | **Passed (2.0 min).** Closed stage: 503, AI `not_configured`. Off stage: signed-out, another person and another app refused; the owner gets pages, AI is off. Chat stage: voice is refused without reaching OpenAI; 2 questions in 2 tool rounds, 116 units from the app's own figures, 1 unsaved draft. The owner script reports $0.0006 for 4 requests; pausing refuses chat with nothing sent; resume works. Voice call 1: renewed once, hung up, microphone off, both drafts back in chat. Two tabs: no second session; "End the other call" works. Locking the phone ends the call at once. The server cuts off a frozen page's call 65 s after the start. Totals: $0.1126 spent, nothing held, 1 overrun of $0.0060 (the designed 5 s cutoff grace), 1 min 52 s of voice, 8 requests |
| Not run by Claude | The full browser suite: Cowork is running it |

**My review of `3d45795` (the base): approve.** I checked: a call ends when the phone locks or the page closes; renewals; two tabs; drafts shared between voice and chat; safe rendering of model text; deleting chat history; history kept apart for demo and real data and out of backups; and that the beta and production builds hold none of it. `npm run check` passed (877 tests), the Worker passed 240 tests, and the beta AI guard check passed. The browser suite ran 158 passed, 3 skipped and 1 flaky. Notes:
1. Fixed by `ee61dda`: "Erase all data" left the AI chat history.
2. Still open (test only): `e2e/ask-ai.spec.ts:286` reads `bodies[1]` before the second request arrives (1 in 30 failed on desktop). Wait for the reply text, or `expect.poll(() => bodies.length)`.
3. Still open (nit): after "End the other call", the first tab's own close gets 404, so voice stays off there until a reload. Treat `not_found` as already ended.
4. Suggestion: show the host of clickable https links in model text.

The rehearsal found one real defect, fixed in `56cd36e` with a regression test. Calling the global `fetch` as a method (`this.fetcher(...)`) throws "Illegal invocation" in workerd, so every signed-in request got 503.

## 2026-12-27 — Split by price paid (`claude/price-paid` @ `afebf60`), owner-approved method

On the live beta `12e628e`; not deployed. Engine in `src/domain/lots.ts`, names in `docs/BULK_LOTS.md`.

| Check | Result |
| --- | --- |
| `npm run check`, `npm run test:tz` | Pass: 866 tests, × 3 time zones |
| New tests | 18 domain tests, including $10 + $30 with $4 tax → $11 and $33, and 300 seeded receipts that always add up to the cent. 6 backup tests: exact round trip, version 2 only with price paid, a damaged price refused |
| Tests that catch a regression | Making the loader coerce the method again fails 1 test; writing every backup as version 1 fails 3; weighting by estimates fails 12 |
| Browser, desktop + iPhone 13 | `e2e/lots.spec.ts` + `e2e/restore-drill.spec.ts`: 22 passed. That includes the new test: restore a price-paid lot, the lot page with axe, correct a price, the history, and a version-2 download |
| `scripts/upgrade-check/run.sh` | Passed: no differences |
| Older builds | Production `281d57b` and the beta `12e628e` refuse `version > 1`, so they refuse a price-paid backup instead of misreading it |

## 2026-12-27 — Attachments extract route (`claude/ai-core` @ `b2d04e4`), off by default

`POST /api/ai/attachments/extract` behind `AI_ATTACHMENTS_ENABLED` (shipped `"false"`). Tested
against a fake OpenAI only. Worker typecheck clean; **267 tests pass** (26 new). They cover:
- off until switched on;
- every refusal before reserving: shape, page count, type from the image's own bytes, size, and real records;
- the upstream body: strict schema, `input_image` parts, no tools, `store: false`;
- the schema's strict-mode rules;
- the reservation, set by image size and not by bytes;
- field-by-field checks, with unreadable fields kept as printed when safe;
- the 100-line cap;
- every failure path and what it is charged;
- documents a day, including ones still in flight;
- logs and ledger holding counts only.

## 2026-12-27 — iPhone keyboard fix (`12e628e`) deployed to the private beta (run 8)

| Check | Result |
| --- | --- |
| Owner's go | "I approve deploying the iPhone keyboard fix 12e628e to the private beta. Send me the link when it's ready for my phone test." (2:31 PM Central, relayed by Cowork after both reviews passed `12e628e1f8c573057ffe1dc338880b11c78f186e`). His limits the same day: ask before spending money, activating paid AI, uploading real inventory to OpenAI, granting tester access or deploying anything beyond the keyboard fix |
| Push | `beta` fast-forwarded `e1e3dba..12e628e` (no force): one commit, 19 files, nothing from `worker/`, `src/ai/assistant/`, the gateway, the AI contract or `.github/` |
| Run 52167491850 (run 8) | Build: 54 test files (842 tests), beta build `12e628e-my6b2vfh`. Deploy waited in the `beta` environment until **Luis3377 approved it** (Claude did not approve); finished 20:48:31 UTC; 55 files uploaded (4 already there); deployment `958f20e4.stockpilot-beta.pages.dev` |
| Deployed artifact (`dist-beta`) | 59 files; `version.json` build **`12e628e-my6b2vfh`**, built 20:33:36 UTC; no AI address (`/api/ai`, `openai.com`, `scan.test`, `workers.dev`) and no test hooks |
| Feedback link | "Feedback link inserted (1 place(s) in 1 file(s))" at deploy time; no form address in the build or deploy log |
| Signed out | `302` to Cloudflare Access on the root, `/version.json`, `/index.html`, `/manifest.webmanifest`, `958f20e4` (root and `/version.json`) and the previous `26050bd3` |
| Records | GitHub deployment for `12e628e`: success (`e1e3dba` now inactive). Production still `281d57b` |
| Not rechecked | The Workers (scanner and owner voice): nothing in this run touches them |

## 2026-12-27 — iPhone keyboard fix `12e628e` (SP-061, SP-059, SP-060): Claude's review

`codex/ask-stockpilot` @ `12e628e1f8c573057ffe1dc338880b11c78f186e` (ChatGPT), one commit on the live
`e1e3dba`. Reviewed read-only in a clean checkout; nothing deployed. **Verdict: approve for the private
beta**, with phone testers still waiting for Luis's real-iPhone retest (`docs/beta/ASK_RETEST.md`), as
the commit itself says.

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | Pass, 842 tests |
| `npm run test:tz` (Chicago, Los Angeles, Tokyo) | Pass, 842 × 3 |
| `npm run test:worker` | Pass, 88 |
| Full browser suite, `CI=1`, desktop + iPhone 13 | 567 passed, 0 failed, 0 flaky, 21 skipped (18.0 min) |
| `scripts/upgrade-check/run.sh` | Passed: no differences |
| `scripts/version-guard-check/run.sh` | Passed |
| `scripts/beta-ai-guard-check/run.sh` | Passed |
| New web addresses in the diff | None |

**What changed.** `src/pages/phoneViewport.ts` makes the Ask screen (and the two Talk sheets, through a
new `overlayRef` on `Dialog`) follow Safari's *visual* viewport: `top` = `visualViewport.offsetTop`,
`height` = `visualViewport.height`, updated on its `resize` and `scroll` events and on window resize.
On phones the Ask shell is `position: fixed`, so the document no longer scrolls and Safari's pan can't
push the composer above the screen. While the keyboard is open (`innerHeight - visualViewport.height >
100`) the header, demo banner, tabs and hint hide, "· Demo mode" moves into the title, and a short
landscape view puts the title beside the composer. SP-059: a stock change while a sale draft is open now
reopens the count question, so "1" is accepted. SP-060: the test fix proposed in my `e1e3dba` review.

**Extra phone probe** (beta build, iPhone 13 profile, Safari-style reports where only the visual viewport
changes; `scratchpad/sp061/probe.cjs`), all pass:
- a pan in five steps (0 to 336 px): Send and the field stay inside the visible area; the document stays
  at scroll 0; demo mode stays labelled;
- 60 scroll events with random pans: the shell lands on the last one;
- a 60 px difference (hardware keyboard bar): no compact layout; pinch zoom (scale 2): inline sizes cleared;
- a browser whose whole page shrinks with the keyboard (Firefox on Android works this way): the composer
  stays visible, without the compact layout; `e1e3dba` scrolled the document by up to 52 px there, this
  build doesn't;
- rotation with the keyboard open (portrait, 844 × 340 landscape, back): title, field and Send visible,
  76 px of transcript, no sideways scroll; keyboard closed: full height again;
- leaving Ask with the keyboard layout on: nothing left behind on Inventory;
- Talk over an inventory scrolled to 400 px: field and Preview visible, and the inventory keeps 400 px
  through opening, typing and closing (same as `e1e3dba`);
- desktop 1366 × 900 and a 1024 × 1366 tablet: the phone rules don't apply.

**Reading of real iOS Safari behaviour** (not testable in Chromium; for Luis's retest):
- `window.innerHeight` stays at the layout viewport height when Safari's keyboard opens (only the visual
  viewport shrinks), so the keyboard test works there. If a browser shrinks `innerHeight` too, only the
  compact layout is lost; the composer still follows the visible area (probe above).
- The `scroll` listener fires during Safari's keyboard animation. Each event moves the fixed shell, which
  can trail by a frame: a brief shake while the keyboard opens would be cosmetic.
- Home Screen app: the same viewport rules apply. Two things to look at: after closing the keyboard,
  WebKit has sometimes left the viewport offset until the next event (a gap at the bottom); and the top
  safe-area padding stays while typing, which may show as an empty strip at the top.
- Rotation: Safari can report a stale height for one event while rotating; the next event corrects it.
- `Dialog` `overlayRef`: a stable module-level ref callback with React 19 cleanup; only the two Talk sheets
  pass it. On the `fixed inset-0` overlay, an inline `height` with `top` makes `bottom: 0` ignored, as
  intended. Closing the sheet runs the cleanup.
- Outside the fix: screens 1024 px wide and up (an iPad in landscape, a 12.9-inch iPad upright) use the
  desktop layout, where Safari scrolls the field into view itself. Check an iPad if any tester uses one.

Small notes, not blocking: Cowork's retest should include closing the keyboard in the Home Screen app,
and watching for a shake as the keyboard opens.

## 2026-12-27 — Ask StockPilot (`e1e3dba`) deployed to the private beta (run 7)

| Check | Result |
| --- | --- |
| Owner's go | "yes" to "Do you approve putting the Ask StockPilot tab (version e1e3dba) on your private beta?", 11:41 PM Central, Dec 26, relayed by Cowork after both reviewers passed `e1e3dba` (Cowork: 841 unit tests; full suite 561 passed, 0 failed, 21 skipped). Covers that commit and the private beta only: not paid AI, production, the owner-voice Worker, tester access or spending |
| Push | `beta` fast-forwarded `f2c84b9..e1e3dba` (no force); the three commits are `5aa2428`, `c546889`, `e1e3dba`, as reviewed |
| Run 52064283039 (run 7) | Build: 841 unit tests, beta build `e1e3dba-my5fa7h0` with the stand-in address. Deploy waited in the `beta` environment until **Luis3377 approved it** (Claude did not approve); finished 05:44:46 UTC; deployment `26050bd3.stockpilot-beta.pages.dev` |
| Feedback link | "Feedback link inserted (1 place(s) in 1 file(s))"; no form address in the build or deploy log |
| Signed out | `302` to Cloudflare Access on the root, `/version.json`, `/manifest.webmanifest`, `/assets/`, `/index.html`, `26050bd3` (root and `/version.json`), and the older `65f1cef3`, `a7350b1f`, `a5f8bec8`, `d0efa57c` |
| Records | GitHub deployment for `e1e3dba`: success (`f2c84b9` now inactive). Production still `281d57b`; last Pages run Oct 28 |
| Workers (read-only API) | Unchanged since the voice-off upload: scanner deployment `75122ae5…` (Nov 11), owner voice last changed 03:38 UTC with `VOICE_ENABLED` false |
| CI run 52064283044 (run 182) on `e1e3dba` | All four jobs pass: test, e2e desktop, e2e mobile, scanner-backend |

Next: Cowork's signed-in retest on Luis's desktop (`docs/beta/ASK_RETEST.md`). On a real iPhone: the
first microphone tap with the permission prompt, VoiceOver reading each reply once, the keyboard
keeping the newest answer in view (SP-055).

## 2026-12-27 — Ask StockPilot Phase A at `e1e3dba` (Claude's independent review)

`codex/ask-stockpilot` @ `e1e3dba625c12b5d90f8a6a84f7b34d18aac6005` = `5aa2428` + `c546889` (SP-055 to
SP-057) + `e1e3dba` (SP-058 wording, tracker entries). Base `f2c84b9`. No change to dependencies, the
Worker, workflows or scripts. Read only: nothing pushed to ChatGPT's branch, nothing deployed, paid AI off.

| Check | Result |
| --- | --- |
| `npm run check` | 841 unit tests pass, typecheck and build OK |
| `npm run test:tz` (Chicago, Los Angeles, Tokyo) | 841 × 3 pass |
| `npm run test:worker` | 88 pass |
| Full browser suite, `CI=1`, desktop + iPhone 13 | 560 passed, 0 failed, 21 skipped, 1 flaky, 18.4 min. The flaky one, `polish.spec.ts:104` (mobile), is an old test race, below |
| `scripts/upgrade-check/run.sh` | Pass from production `281d57b` and from the beta's `f2c84b9`: no differences |
| `scripts/version-guard-check/run.sh` | Pass (from `281d57b`) |
| `scripts/beta-ai-guard-check/run.sh` | Pass: every beta build with an AI address is refused |
| SP-055 (keyboard hid the newest answer) | Pass. iPhone 13 profile, six turns ending in a sale draft, message box focused, viewport 520/420/360 px: the newest answer stays fully inside the chat area, the page itself never scrolls, no sideways scroll, focus and Send stay. The three resize tests pass on both projects |
| SP-056 (draft lost on leaving Ask) | Pass. Draft, messages and unsent text survive Inventory and Settings and come back; cleared on mode, currency or dataset change and on reload, by design and test |
| SP-057 (beta code in production) | Pass. Own production builds of `f2c84b9` and `e1e3dba` compared: no Ask, conversation or voice strings in any `e1e3dba` production file (`f2c84b9` production still carried "Talk to StockPilot"). The first-load script is 85 KB smaller (982 → 897 KB); the question engine now loads with Insights. Only new production file: a 230-byte icon chunk |
| SP-058 (beta Settings privacy sentence) | Pass. Matches the suggested wording; the standard build's sentence is unchanged |
| More menu, lessons, accessibility (probes from the `5aa2428` review) | Same as on `5aa2428`: phone tabs, keyboard and Escape, every entry, 320 px, no Ask or More during a lesson, axe 0 violations light and dark |

**`store.ts` (`datasetRevision`, `replaced`).** In-memory only: not in `AppData`, settings, IndexedDB or
backups; database version 2 and the backup format unchanged; no migration. The message keeps its kind
(`data`), so the receiving code path and the order of saves are as before. `resetDemo` now also tells
other tabs (it didn't before), which only makes an open demo tab refresh. Only the Ask outlet reads the
revision. A tab bumps it when it replaces its own dataset, and a receiving tab only when `replaced` names
the dataset it shows.

**Mixed tabs: live `f2c84b9` build and `e1e3dba` on one origin** (shared IndexedDB and tab channel,
throwaway profile; 21 of 21 checks pass):
- each tab sees the other's new items, nothing lost; an ordinary edit in the old tab keeps the new tab's Ask draft;
- the old tab follows the new tab's erase and restore (it ignores the extra field); the new tab follows the old tab's erase;
- a restore or an erase in a new tab clears Ask drafts and messages in itself and in another new tab;
- both tabs show the existing older/newer-version notice; no page errors.

Observation, not a defect: an erase or restore in an *old* tab can't name the dataset, so a new tab keeps
its Ask draft. A stale sale draft can't be reviewed (its item is gone); a purchase draft only opens the
normal form. This only lasts while an old tab is open, and the new tab already shows "An older version
of StockPilot is open in another tab".

**Backups across versions:** a backup from `f2c84b9` restored into `e1e3dba` and the reverse (2 items,
1 sale): the dialog summarises the file, the screen shows exactly the restored items, and a fresh backup
holds the same items, sales and format.

**Flaky test (old, test only; proposed SP-060, S4).** `polish.spec.ts:104` ("switching to Small business
later sets the low-stock default, and says so") reads `getByTestId('toast').first()`. Onboarding's
"You can start a lesson any time…" toast appears about half a second before the mode-switch toast, both
last 3.5 s, and new toasts stack below. So the mode toast is "first" only in the gap between the two
dismissals, and Playwright's checks, up to a second apart, can miss it. 40 phone runs without retries:
11 failed on `e1e3dba`, **10 failed on `f2c84b9`**: the same rate, so the race predates Ask. Both toasts
show as intended. With `.filter({ hasText: 'New items get a low-stock alert at 5' })` and `toBeVisible()`
it passed 40 of 40 (tried in the local review worktree only, then restored). With CI's one retry, a
run fails roughly one time in fourteen.

Small notes for later, not blocking: Ask isn't covered by the SP-041 leave question on reload or close
(desktop browsers could ask; phone browsers don't show that question anyway). SP-059 stays deferred.

Verdict: **approve `e1e3dba` for the private beta.** No blocker. Luis decides on any deploy.

## 2026-12-27 — Owner voice: the paid call (live, then off)

| Step | Run | Result |
| --- | --- | --- |
| Luis's go (8:50 PM Central, Dec 26): one owner-only call of up to three minutes | — | Cowork first checked that both secrets were saved and voice was still off |
| `live` (`8009ece`) | 52046898654, approved by Luis3377 | Cloudflare: voice `true`, address the Worker's own, trial `owner-trial-1`, secrets `OPENAI_API_KEY` and `VOICE_PASS` present. Signed out: the page, an asset and `/voice/status` redirect to the Access sign-in; previews off. Claude sent nothing to `/voice/session` |
| The call | — | Luis, on his iPhone; done by 9:32 PM Central, Dec 26; "went very well" (relayed by Cowork) |
| `off` (`7d26ec6`) | 52051222308, approved by Luis3377, finished 03:38 UTC | Cloudflare: voice `false`; address, trial ID, both secrets and the trial store binding unchanged. Signed out: same redirects; previews off |
| Scanner, beta, production, PR #23 | — | Unchanged against the snapshot after every stage |
| Actual usage and cost | — | Read by Cowork from OpenAI at about 9:39 PM Central: **$0.09** in total (`gpt-live-1.2` audio $0.09; `gpt-6-luna` under $0.001), 11 requests, 23,783 tokens. Figures may still lag. Estimate was about $0.25. Cowork also saw `enabled: false` signed in |

No public log contains the account ID, the address or a token. Each stage commit changed only
`owner-voice-stage`, with the workflow byte-for-byte as reviewed at `1753898`.

## 2026-12-27 — Owner voice: voice-off uploads from GitHub Actions

Luis approved the GitHub route (relayed by Cowork, 8:19 PM Central, Dec 26). Cowork set up the
`owner-voice` environment with him. `claude/owner-voice-deploy` starts at `1753898`; each stage is one
commit changing only `owner-voice-stage`. Those commit messages carry no attribution lines, because the
workflow requires them to be exactly `Owner voice stage: <stage>`.

| Stage | Run | Result |
| --- | --- | --- |
| `closed` (`5504e7c`) | 52044367185, approved by Luis3377 | Build: stage check, commit check, app and Worker tests, build all pass. Upload: voice `false`, address and trial ID empty. Token, account ID and address masked; none appear in the public log |
| `origin` (`87bdb9b`) | 52045651475, approved by Luis3377 | Same checks pass. Cloudflare reports voice `false`, the address exactly the Worker's own, trial `owner-trial-1`, no secret bindings |
| Signed out, after each stage | — | The page, an asset, `/voice/status` and `/voice/session`: all 302 to the Access sign-in. Previews off |
| Scanner, beta, production, PR #23 | — | Unchanged against the snapshot taken before the first push: scanner's 11 November deployment, `beta` `f2c84b9` (302), production `281d57b`, `cca26b3` |

Stopped there, as asked: stage `live` needs Luis's explicit go for paid use.

## 2026-12-27 — Owner voice: first upload attempt, and the GitHub Actions upload route

| Check | Result |
| --- | --- |
| Voice-off upload of `cca26b3` from Claude's cloud session (after Cowork passed the commit) | **Failed safely**: `401 Unauthorized` sending the page files. The session's proxy replaces the `Authorization` header on `api.cloudflare.com` with the saved token, and wrangler 4.176 sends the page files with a short-lived upload token in that header. Left behind: an empty `stockpilot-owner-voice` entry (no code, no secrets, address and previews off, the address answers 404) |
| Cloudflare Access (Cowork with Luis, before any upload) | On: All traffic, one new Luis-only policy, 24-hour session |
| Workflow `.github/workflows/deploy-owner-voice.yml` (`claude/rc4-voice-docs` @ `1753898`), Claude's local checks | YAML parses; the upload step gives the right command for each of the four stages; it refuses an unknown stage, missing secrets, and a page address that isn't the Worker's own; the stage step refuses a mismatched or crafted commit message |
| The same workflow, Cowork's review | **Pass**: only `live` turns voice on; it triggers only on pushes to `claude/owner-voice-deploy` (which doesn't exist yet); read-only permissions; secrets only in the approved upload job |

Next: Luis's go for the route, then Cowork sets up the `owner-voice` environment with him, then the `closed` upload only.

## 2026-12-27 — PR #23 at `cca26b3` (workers.dev address): review, read only

ChatGPT's commit on `02d9c94`: `workers_dev = true` (`preview_urls` stays `false`) and the matching steps in
`docs/OWNER_VOICE.md`. Nothing else changed.

| Check | Result |
| --- | --- |
| Owner build; owner-voice unit tests; app unit tests; Worker typecheck and tests; shutdown trial; voice-lab browser tests | Pass: 21, 861, 93, trial, 10 |
| `wrangler deploy --dry-run -c wrangler.voice-owner.toml` | Passes |
| Local call rehearsals (real Worker, real WebRTC both ends, stand-in for OpenAI) | 21/21 (End call), 22/22 (server cutoff) |
| First upload as checked in (voice off, empty `OWNER_ORIGIN`, no secrets) | The page, an asset, `/voice/status` and `/voice/session` all 403; no outbound request |
| Regular and beta builds | No owner-voice code; beta paid-AI guard passes |

**Verdict: pass.** Next: Cowork's independent check of `cca26b3`, then Luis's go for the voice-off upload.

## 2026-12-27 — Owner voice trial preparation: docs check and local call rehearsal (`02d9c94`)

At Luis's request (real conversational AI voice first). Nothing deployed, no key, nothing spent.

| Check | Result |
| --- | --- |
| OpenAI's current docs | `gpt-live-1.2` in the Live create enum; `gpt-6-luna` the delegation guide's starting model; WebRTC set-up (`oai-events` before the offer, ICE gathered, no `session.start`, wait for `session.started`), delegated tool loop, and every session field match. Default voice `marin`. $0.05 a minute active voice; `gpt-6-luna` $0.10/$0.50 per million tokens; a 15 s charge at creation, credited once the session runs. Project spend limits can hard-stop (429 `project_spend_limit_exceeded`), with some lag. Not stated: Safari/iOS guidance, barge-in mechanics (GPT-Live is "full duplex"), sideband billing |
| Cloudflare's current docs | Worker-level Access ("All traffic") covers `workers.dev`; needs Zero Trust. A custom domain needs a zone in the account. SQLite Durable Objects are on the free plan. Alarms retry up to 6 times from 2 s |
| Local rehearsal, real Worker code in Miniflare + real Chromium WebRTC on both ends (a second page answers as OpenAI; every outbound request intercepted), iPhone 13 screen | End call run 21/21, server-cutoff run 22/22: page served with its CSP, no violations; session body as reviewed; AI voice track plays; microphone streams while the AI speaks; captions; delegated inventory, sale, what-if and correction return StockPilot's figures; draft unsaved until Review and Confirm; only allowed events sent; second call 409; End call sends `session.close`; the alarm alone closed the call over the sideband ("confirmed"); nothing stored in the browser |
| `wrangler deploy --dry-run -c wrangler.voice-owner.toml` | Passes (Durable Object, assets, vars bound; 12 KiB) |
| Blocker | `workers_dev = false`, `preview_urls = false`, no routes: no reachable address without a custom domain. Reported to ChatGPT on PR #23 |

## 2026-12-27 — Voice follow-ups (`f2c84b9`) deployed to the private beta (run 6)

| Check | Result |
| --- | --- |
| Owner's go | "yes" to "Do you approve putting the voice update (version f2c84b9) on your private beta?", 6:49 PM Central, relayed by Cowork; covers that commit and the private beta only |
| Push | `beta` fast-forwarded `d4a1126..f2c84b9` (no force); the three commits are PR #22's, reviewed and passed by Claude and Cowork |
| Run 52033949479 (run 6) | Build: 840 unit tests, beta build with the stand-in address. Deploy waited in the `beta` environment until **Luis3377 approved it**; finished 00:54 UTC; build `f2c84b9-my54tkya`, deployment `65f1cef3.stockpilot-beta.pages.dev` |
| Feedback link | "Feedback link inserted (1 place(s) in 1 file(s))"; no form address in the build or deploy log |
| Signed out | `302` to Cloudflare Access on the root, `/version.json`, `/manifest.webmanifest`, `/assets/`, `65f1cef3` (root and `/version.json`), and the older `a7350b1f`, `a5f8bec8`, `d0efa57c` |
| Records | GitHub deployment for `f2c84b9`: success (`d4a1126` now inactive). Production still `281d57b`; last Pages run Oct 28 |

Next: Cowork's signed-in retest on Luis's desktop (update notice in the tab kept on `d4a1126`, SP-051,
SP-052), then the real-iPhone voice retest (SP-048, SP-053).

## 2026-12-27 — Re-review of the owner-only live voice prototype at `02d9c94` (PR #23), read only

Against the five conditions from the `f04f4cc` review. The app code outside `src/ownerVoice` matches
`f2c84b9`; the only other changes are the owner build script and two TypeScript include lines. No key,
spending or upload.

| Condition from `f04f4cc` | `02d9c94` |
| --- | --- |
| 1. The page may send only three events | Met: `allowed_client_events` = `response.item.create`, `response.create`, `session.close` |
| 2. The server ends the session | Met: the Worker keeps the session ID, stores it and a Durable Object alarm (due 3 min after the request) before returning the SDP answer, and closes over the sideband. If storing fails, it closes at once and returns nothing |
| 3. Cost settings | Met: 1,000 output tokens, low reasoning effort, default tier, `store: false`. The reference documents `store` on the session ("forking and recording download", default false). The delegated Responses settings have no `store` field and the Live docs don't say how delegated calls are kept |
| 4. Cowork's demo issues | Met: a second transaction is refused while a draft is pending; `target` takes a stock SKU or `DRAFT`; a name fix changes only the name |
| 5. Owner steps documented | Met in `docs/OWNER_VOICE.md` (Luis-only Access, dedicated project with a hard limit, prepaid with no auto-recharge, one trial ID, admission off after) |

| Check | Result |
| --- | --- |
| Owner build, 21 owner-voice tests, 861 app tests, Worker typecheck and 93 tests, shutdown trial, 10 voice-lab browser tests | All pass |
| Beta and standard builds of `02d9c94` | No owner-voice code; beta paid-AI guard passes; workflows and dependencies unchanged; no key in the files |
| Alarm when the call already ended (local, stubbed: attach refused with 404, closed at once, or answered with an error) | 7 attach attempts over 139–168 s (Cloudflare's alarm retries), then "unconfirmed" saved, session ID deleted, no new session. Finite and free of new sessions |
| Tool-round cap | Stops before running the 5th round in a row or the 13th in a call, then ends the call. With one tool per round, a sale or correction takes about 2 rounds; a dense 3-minute script uses about 6–9 |

Notes (not blockers): a normal trial (ended by Luis or the page timer) will also record "unconfirmed",
and production has no way to read that status, so check usage in the OpenAI project instead. Keep the
key for at least 6 minutes after the call starts, so the alarm and its retries can still close it. One
call holds one draft (Discard and Review only appear after the call), so the iPhone checklist's
purchase path and lamp sale can't both run in the single trial: choose one and expect the other to be
refused.

**Verdict: approve `02d9c94` for one owner-only trial**, with the owner steps in `docs/OWNER_VOICE.md`
and Luis's go for that exact commit.

## 2026-12-27 — PR #22 at `f2c84b9` (SP-051, SP-052): review and release checks, read only

`codex/voice-followups` = `4bdb23e` + one commit. `d4a1126` (live) is an ancestor, so `beta` can
fast-forward to it. Checked on a clean checkout of `f2c84b9`.

| Check | Result |
| --- | --- |
| `npm run check`, `npm run test:tz`, Worker tests, feedback-link tests | Pass: 840 unit tests (and 840 in each of Chicago, Los Angeles, Tokyo), Worker 88, 5 |
| Full browser suite (`CI=1`, desktop + iPhone 13, 4 workers) | 531 passed, 0 failed, 21 skipped, 19.7 min; 2 marked flaky (`count.spec.ts:76`, `:108`, desktop): the first attempts hit "This screen couldn’t be loaded" because Claude's own `npm run check` rebuilt `dist/` (the folder the test server serves) at that moment. The whole count file then passed 40/40 (5 repeats, both projects, no retries) |
| Layout, conversation, voice and label specs with the CI fonts | 55 passed, 7 skipped |
| Upgrade check from the Oct 28 release and from `d4a1126` | No differences, both |
| Version guard; beta paid-AI guard | Pass; pass |
| Feedback-link step on a workflow-equivalent beta build (50 files) | Inserts a correctly shaped form address, removes the stand-in when unset, refuses another address |
| Standard (production) build | No speech or conversation code |
| SP-051, iPhone 13, microphone on, scrolled to the picker | Fixed: tapping the picker (pauses the microphone) and the 15 s listening timeout leave it in view; choosing an item, a suggestion button, or sending from the reply box shows the new reply |
| SP-051 with the keyboard shrinking the window to 380 px | The pinned draft and reply box stay visible; the newest reply is hidden until the next one (SP-053, S4) |
| SP-052 and about 25 engine cases | Fixed: "two total", "two each", "three altogether" ask "items or $?"; every price change while the count question is open is said ("I have $2.00 total. Only 6 available…"); earlier money, fee and count cases unchanged |

**Verdict: approve `f2c84b9` for the private beta**, once Cowork passes the same commit and Luis gives
his go. SP-048 (real screen reader) and SP-053 (S4) stay open for the real-phone retest.

## 2026-12-26 — Review of the owner-only live voice prototype (`f04f4cc`, PR #23), read only

ChatGPT's `codex/owner-live-voice` = `4bdb23e` + one commit: a separate Worker
(`worker/wrangler.voice-owner.toml`) and page (`voice-lab/`) for a paid OpenAI voice trial with demo
inventory only. Nothing deployed, no key exists. Reviewed without editing it, against OpenAI's current
GPT-Live guides and API reference (WebRTC, delegation, session events, sideband).

| Check | Result |
| --- | --- |
| Voice-lab build, unit tests (12), Worker typecheck and tests (91), concurrency trial (3 requests → 1 session) | Pass |
| Voice-lab browser tests (desktop + phone) | Pass: 8 |
| Beta paid-AI guard (`scripts/beta-ai-guard-check/run.sh`) | Pass |
| Beta and standard builds of this commit | None of the owner-voice code, provider address or event names |
| App code, workflows, `vite.config.ts`, scripts, dependencies | Unchanged; nothing in `src/` outside `src/ownerVoice` imports it; the scanner Worker doesn't import it |
| Key-shaped strings in the commit or the voice-lab build | None (only the existing fake test key in the Worker integration test) |
| API contract | Matches the docs: session endpoint and body, SDP answer, data channel label, lifecycle and transcript events, delegated function calls and how results are returned; `strict` and `parallel_tool_calls` are documented fields of delegated function tools |

**Verdict: not yet for a paid trial.** What's in place is sound: the trial pass, the one-attempt claim,
no retries, no provider errors relayed, SDP checks, a strict security policy on the page, voice off by
default, no public address. Two documented controls are missing:

1. **The page's data channel is unrestricted.** OpenAI's `client.data_channel.allowed_client_events`
   (startup only) isn't set, so the connected page may send any client event, including
   `session.update`, which can change the delegated model, reasoning effort, service tier, output
   limit and tools (hosted ones included), and `response.create` in a loop. The page only needs
   `response.item.create`, `response.create` and `session.close`.
2. **Nothing on the server ends the session.** The three-minute limit is a browser timer, and the
   docs state no maximum length for a WebRTC session. The create response returns `session.id`,
   which the Worker drops; with it, the server can attach at `/v1/live/sessions/{id}/attach` with the
   key and send `session.close`. A Durable Object alarm can do that at a fixed time (a few hours of
   work with tests). The SDP answer should go back only once the alarm is stored.

Conditions and suggestions: Claude's reply to Cowork (session log, 2026-12-26).

## 2026-12-26 — Review of the voice follow-ups (`4bdb23e`, PR #22), read only

ChatGPT's `codex/voice-followups` = `d4a1126` + two commits (`df9dc44`, `4bdb23e`). Reviewed without
editing the voice files, on a clean checkout of `4bdb23e`. Not deployed.

| Check | Result |
| --- | --- |
| Voice unit tests (conversation, quick entry) | Pass: 82 (Cowork: 831 in all, typecheck clean) |
| Full browser suite (`CI=1`, desktop + iPhone 13, 4 workers) | Pass: 529 passed, 0 failed, 0 flaky, 21 skipped, 19.3 min. `close.spec.ts:61` passed on both projects |
| SP-047, transcript past 8 exchanges | Fixed: turns 9 and 10 add and remove one entry each, no existing entry rewritten |
| SP-049, iPhone 13 after six turns and two what-ifs | Fixed: a pinned line above the reply box shows the real draft (3 × lamps, $25.00) while the replies show the what-if; no sideways scroll at 320 px with a long name |
| SP-050 | Fixed: "make it 2" after the count question; "I bought lamps" asks how many; "12 pounds" and "tomorrow" say why; the button's name includes "Listening…"; playback errors no longer say "no local voice" |
| Cowork's dead end (6 lamps, "sold ten … 100 total", "$2", "2") | Fixed: 2 × lamps, $100.00 total, Review enabled. The count question stays open through several wrong answers; a fee question takes precedence |
| Money (fees, what-ifs, cents, currencies) | Unchanged: the same results as the `d4a1126` review |
| SP-048 | Still open (interim words inside the live log; needs a real screen reader) |
| New | SP-051 (S3, new here: the window jumps back and hides the item picker on phones); SP-052 (S3, already live: "two total" as a count answer changes the price) |

## 2026-12-26 — Voice conversation (`d4a1126`) deployed to the beta: release checks and post-deploy checks

The owner's go for `d4a1126`, private beta only, was relayed by Cowork (Luis, 4:12 PM Central). The
full suite and unit runs on `d4a1126` were from the review earlier the same day (below); these are the
release checks on a clean checkout of `d4a1126` just before the push, and the checks after it.

| Check | Result |
| --- | --- |
| Upgrade check: data saved by the Oct 28 release, and by `dc5925d`, opened here | Pass both: no differences |
| Version guard (old release vs this build, two tabs) | Pass |
| Every beta build refuses paid AI (`scripts/beta-ai-guard-check/run.sh`) | Pass |
| Feedback-link insert step: tests, and on a workflow-equivalent beta build | 5/5; inserts the link, removes the stand-in when unset, refuses a bad link |
| Layout, conversation, voice and label specs with the CI fonts (DejaVu Sans) | 43 passed, 7 skipped (single-project tests) |
| `beta` fast-forward | `dc5925d..d4a1126`, no force; `dc5925d` is an ancestor of `d4a1126` |
| Run 52017081053 (run 5), build job | Pass: 821 unit tests, beta build. Artifact: 50 files (same list as a local build), no form address, the stand-in once; `version.json` build `d4a1126-my4zfjnw` |
| Deploy job | Waited for review; **approved by Luis3377 in GitHub**, not by Claude. Deployed 22:23 UTC. Log: "Feedback link inserted (1 place(s) in 1 file(s))", new deployment `a7350b1f`; no form address in either log |
| Signed out | `stockpilot-beta.pages.dev`, `/version.json`, `/manifest.webmanifest`, `a7350b1f`, `a5f8bec8` (previous) and `d0efa57c` (older) all answer `302` (sign-in) |
| GitHub deployment record (environment `beta`) | `d4a1126`, success, `https://stockpilot-beta.pages.dev` |
| Production | `claude/stockpilot-prototype` still `281d57b`; last Pages run Oct 28 |

Left for Cowork: the update notice in the tab kept open on `dc5925d`, the build shown in Settings and
the baseline figures.

## 2026-12-26 — Review of voice conversation mode (`d4a1126`, PR #21), read only

ChatGPT's `codex/voice-conversation` = `dc5925d` + two commits. Reviewed by Claude without editing
the voice files; run on a clean checkout of `d4a1126`.

| Check | Result |
| --- | --- |
| `npm run check`, `npm run test:tz`, Worker tests | Pass: 821 unit tests (and 821 in each of Chicago, Los Angeles, Tokyo), Worker 88 |
| Full browser suite (`CI=1`, desktop + iPhone 13, 4 workers) | Pass: 521 passed, 0 failed, 0 flaky, 21 skipped, 18 min |
| Standard (production) build | No speech recognition, speech playback or conversation code |
| About 70 turns through the conversation engine (fees, corrections, what-ifs, stock, dates, currencies) | Every amount exact; details below |
| iPhone 13 layout after six turns, stand-in speech | Draft card 16 of 88 px visible above the reply box (SP-049) |
| Live regions while the microphone is open | Status line and interim words change (SP-048) |
| Transcript past 8 exchanges | No entry added from the 9th turn; all entries rewritten (SP-047) |

- **Money and percentage fees:** a spoken percentage is shown as an amount and needs "Use fee" or
  "yes" (13.25% of 35.00 → 4.64; 50% of 10.05 → 5.03, rounded half-up without float error). A price or
  quantity change after a percentage fee asks to confirm both; "cancel change" keeps both originals.
  Over 100%, or "dollars … percent", is refused. Fixed fee amounts and percentages don't mix silently.
- **Corrections:** "make it 25" asks "25 items or $25.00?" (Cowork's blocker, ChatGPT's SP-044); a
  bare number with a draft is never applied without saying what changed. A new purchase while a draft
  exists is refused ("I kept the draft unchanged"), never swapped in.
- **Stale or late speech:** every microphone and speech callback checks a generation counter that
  each stop, pause, interrupt, typed key, choice, Review, close or app switch moves on. The app's
  voice never overlaps the microphone (it reopens 350 ms after playback ends). Only local voices
  read replies, so reply text isn't sent to a speech service.
- **Saving:** no voice code writes a record. "Save", "confirm", "looks good" and "review" only say
  "Tap Review… Nothing has been saved." Review opens the existing item or sale form, which saves only
  when the person confirms there.
- **SP-042 and SP-043:** fixed and confirmed.
- **Filed for PR #21:** SP-047 to SP-050 (`BUG_TRACKER.md`). None changes a record.

## 2026-12-26 — RC4 + voice entry live (`dc5925d`): Claude's checks after the deploy, and a review of the voice commit

The deploy happened before Claude's usual rerun on the deployed commit, so these ran afterwards, on a
clean checkout of `dc5925d`.

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | Pass: 774 unit tests |
| `npm run test:tz` (Chicago, Los Angeles, Tokyo) | Pass: 774 in each |
| Worker tests | Pass: 88 |
| Full browser suite (`CI=1`, desktop + iPhone 13, 4 workers) | Pass: 505 passed, 0 failed, 0 flaky, 21 skipped (the usual desktop- or phone-only tests), 18 min. All 10 voice tests passed |
| Standard (production) build from `dc5925d` | No speech-recognition code and no voice parser. The button's label is in the bundle but never shown (`CHANNEL === 'beta'`) |
| Microphone, beta build, with a stand-in speech engine | Opening the window doesn't start the microphone. Start starts it; hiding the app, Esc while listening, and a result each stop it; a late "end" changes nothing. No page errors |
| Run 52005618614 (run 4, approved by Luis3377) | Build and deploy jobs succeeded. Deploy log: "Feedback link inserted (1 place(s) in 1 file(s))". Neither log nor the artifact (51 files) holds a Google Form address; the artifact holds the stand-in once; `version.json` says `dc5925d-my4vwefl` |
| Signed out | `stockpilot-beta.pages.dev`, its `/version.json`, the new deployment `a5f8bec8` and the old `d0efa57c` all answer `302` (sign-in) |

**Review of the voice commit (`4e327ff..dc5925d`), read only** (ChatGPT is working in those files):

- **Money:** amounts go through `parseMoneyInput`. Ambiguous number words ("one twenty", "twelve fifty",
  "fifteen hundred"), comma decimals, cents without dollars, and a currency other than the one in
  Settings are refused. A purchase total is split into a unit cost only when unit × quantity gives the
  total back to the cent (3 for 10 → 3.3333 each, 10.00 total), and the item form shows that unit cost
  unrounded. A sale's spoken amount goes to the sale form as a total, never recalculated. About 35
  phrases tried: no wrong amount.
- **Dates:** only a trailing "today" or "yesterday", on the local calendar (`addDays(todayISO(), -1)`);
  anything else ("tomorrow", "on Monday", a date) is refused. No UTC date conversion.
- **`hasDraft` in `Dialog.tsx`:** the item and sale forms opened from voice always ask "Discard what
  you’ve typed?", even untouched or cleared. Intended (a dictated draft is work), but it departs from
  SP-038 (a cleared form closes at once) and says "typed" for spoken words. Note only. The item form's
  effect doesn't list `draft` among its dependencies; it works because the dialog reopens. Note only.
- **Microphone:** none requested on opening; stopping clears the handlers first, so late events are
  ignored; it stops when the app is hidden, the window closes or the page changes; errors offer the
  keyboard microphone or typing.
- **Saving:** voice never writes a record. Drafts open the existing item and sale forms, which save only
  when the person confirms and keep their checks (closed months, stock, future dates).
- **Accessibility:** the voice window passes axe (in `e2e/voice.spec.ts`). Filed: **SP-042** (S3: the
  preview probably isn't read out by screen readers, because the live region appears with its text)
  and **SP-043** (S4: hints for other currencies and over-large cents point at the wrong thing;
  listening stops silently when the app is hidden).
- **Lessons:** the voice button is hidden while practicing, and no lesson step points at it.
## 2026-12-26 — PR #22 review fixes

The new unit cases reproduced SP-052 on `4bdb23e`. The previous local phone build
also reproduced SP-051 and the $2 total. After the changes, typecheck, 840 unit
tests and all 26 conversation browser checks passed. Two new tests cover focus
and resize with duplicate SKUs and a quantity clarification preserving $100.
Chromium desktop and phone sizes used simulated speech. Real Safari remains open.

## 2026-12-26 — SP-050 quantity retry on PR #22

Two new tests reproduced the dead end on `df9dc44`. After the fix all 831 unit tests passed,
including the intervening fee confirmation and repeated invalid count cases. A local beta build
passed the targeted Playwright test on desktop and phone-sized Chromium. With six lamps in
stock, “$2” kept Review disabled. “2” then enabled Review for two lamps at 100 total.

## 2026-12-26 — Voice follow-ups from d4a1126

- SP-047, SP-049 and SP-050 on `codex/voice-followups`. Seven new unit cases failed on the original commit. The updated voice suites passed 79/79. TypeScript and the local regular and beta builds passed.
- The existing AI question mapping test hit its 5 second timeout during concurrent browser testing. The full app suite passed 828/828 with one worker after the browser runs ended, with unchanged assertions and timeouts.
- Playwright with local Chromium on desktop and phone-sized layouts passed 18/18 conversation checks. After refining short-screen scrolling, 8/8 focused checks passed on the updated build. These runs overlap. Turn nine retained seven original DOM nodes. At 320 × 640 the projected profit and the pinned purchase total were both in view.
- Audio events were simulated. Physical VoiceOver and microphone testing remain open. This work does not resolve SP-048 or change the owner-only candidate. See the [retest steps](docs/beta/VOICE_RETEST.md).

## 2026-12-26 — Cowork voice corrections on PR #21

- Before changes, 17 new cases failed on `643da89`. After changes, 72/72 focused unit tests passed. The full app check passed with 821 tests, TypeScript and the regular build. The final combined quantity and price confirmation was also covered by the focused rerun.
- Local beta build used the placeholder feedback URL and no scanner URL. On desktop and phone-sized Chromium, 22/22 voice tests passed in the first run. A second run on the updated build passed 10/10 focused tests, including the new live-region and background microphone checks. The two runs overlap.
- Verified that an ambiguous correction leaves the existing draft and blocks Review. Checked unit price versus total, changes before pricing, sales at a rate, article and possessive handling, a dozen, and fee confirmation including changes to the sale total.
- Playwright simulated audio. The accessibility check verifies that the preview region persists in the DOM. Physical speech and screen-reader output still need independent testing. See [the retest guide](docs/beta/VOICE_RETEST.md).

## 2026-12-26 — Voice conversation on top of voice entry

- All 793 app unit tests passed with one worker, including 19 new conversation tests and the 25 quick voice tests. The draft remains unsaved during corrections, profit comparisons, duplicate matches and spoken confirmation.
- Local beta build with a placeholder feedback URL passed. Version file present and the scanner URL unset. Voice-only development branch with no deployment or account changes.
- Playwright with a local Chromium 158 executable, one worker. The initial desktop and phone-sized voice run passed 18/18. After adding resale comparisons, all eight conversation checks passed again. These include simulated recognition and playback, late events after pause, local voice fallback, review without saving, and an axe scan at 320 px.
- The tests simulate the speech APIs. Actual microphone recognition, voice quality, echo, iPhone Safari and Home Screen behavior are still open. Use [the physical device retest](docs/beta/VOICE_RETEST.md).

## 2026-12-26 — Voice entry on top of RC4

- 25 parser tests passed. Includes local yesterday across January 1, total vs each, cent precision, non-dollar settings, malformed amounts, fees and shipping.
- Chromium 158 with Playwright via a local executable override. 10 voice tests across desktop and iPhone-sized Chromium, six existing unsaved-form tests and the mobile Reseller width sweep at 320–430 px passed. The desktop copy of the phone-only sweep skipped by design. Two desktop voice tests timed out when run alongside the unit suite, then passed unchanged with a single browser worker. The previous, shorter voice run passed 8/8.
- Simulated speech results, blocked permission, unsupported browser fallback, stop and late callback, collector restrictions, sale review, profit and item lookup. The 320 px draft also passed the included axe checks.
- An existing intent-mapping unit test timed out under concurrent load. The full suite passed 774/774 on the single-worker rerun. No test timeout or assertion was changed.
- Physical voice recognition, iPhone Safari, Home Screen and live beta verification remain open. See [voice retest](docs/beta/VOICE_RETEST.md).

## 2026-12-26 — Release candidate 4 `claude/beta-rc-4`: release checks (deployed later the same day as part of `dc5925d`)

RC3 + the damaged-backup message (`c04a170`), SP-041 (`697b59e`), the feedback link added at deploy
time (`492fa30`) and documentation. App and test code are final at `697b59e`; nothing under `src/` or
`e2e/` changed after it. Checks on a clean checkout of `630ac81` (`npm ci`), except the full browser
suite, which ran on `697b59e` (same app and test code).

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | **749 passed** (was 740: damaged backup, `hasUnsavedWork`, the feedback-link script) |
| `npm run test:tz` (Chicago, Los Angeles, Tokyo) | **749 passed** in each |
| `npm run test:worker` | **88 passed** (Worker unchanged from RC3) |
| Full browser suite (`CI=1`, 2 workers, desktop 1366×900 + iPhone 13), on `697b59e` | **495 passed, 0 failed, 0 flaky**, 21 skipped (17.4 min). Was 483: + the damaged-backup test, the clean-browser restore drill and the 4 SP-041 tests, on both projects |
| Layout specs with GitHub's fonts (`FONTCONFIG_FILE=scripts/ci-fonts/fonts.conf`): layout, segmented-labels, form-problems, leave-unsaved | **38 passed**, 8 skipped |
| Upgrade check from the Oct 28 release (`claude/stockpilot-prototype`) and from RC3 (`020e760`) | **Passed** both: no differences |
| Version guard (`scripts/version-guard-check/run.sh`) | **Passed** |
| Paid-AI refusal (`scripts/beta-ai-guard-check/run.sh`) | **Passed** |
| Beta build as the workflow now makes it (stand-in feedback address) + its AI-off check | OK: `version.json` present, scanner address unset; the stand-in in one file (the main script) |
| Feedback-link step on that build (`scripts/feedback-link/insert.mjs`, made-up Google Form link) | Inserted in 1 place, no stand-in left; served: **Send feedback** opens the link, the welcome note points to Settings, no errors |
| The same with no link set | Stand-in removed; no Send feedback button; the welcome note says to reply to the invitation |
| The same with a link that isn't a Google Form's | **Refused**, exit 1, files unchanged (the deploy would stop) |
| `SP-041` tests with the fix removed | 6 of 8 fail (the two "leaves without asking" cases pass either way, as they should) |

**Clean-browser restore drill** (`e2e/restore-drill.spec.ts`): a business with bulk lots, a bought
Max Bid plan, eBay reports with payouts, a count and two closed months is restored in one browser,
photos are added, a backup is downloaded, and a brand-new browser context restores it from the
welcome screen. Every stored record, the settings (apart from the last-backup time), the text of
15 screens and the photo pixels match; a sale in a closed month is refused; the original is
untouched. 10/10 with `--repeat-each=5` on both projects.

**Feedback link, privacy:** the build log and the artifact carry only
`https://feedback.invalid/stockpilot-beta-form` (it can't resolve). The real link comes from the
`beta` environment's secret, set by Cowork with the owner's OK on 2026-12-26, and is written into
the files only in the deploy job, after approval. Its log prints counts only. The link isn't in the
repository. The forms are still closed: until they're published (checklist B4a), **Send feedback**
leads to Google's "not published" page.

Not checkable from this session: the live site signed in, a real iPhone, the update notice from a
tab left open on RC3, Payouts switches with imported reports by a person. Those are Cowork's RC4
retest (`docs/beta/COWORK_RC4_RETEST_HANDOFF.md`) and Luis (iPhone).

## 2026-12-26 — Cowork's RC3 retest on the live beta: PASS

Claude Cowork, in Luis's browser, following `docs/beta/COWORK_RC3_RETEST_HANDOFF.md` on build
`020e760-my4qxexo`. Test-only: saving was done in demo mode; no settings changed.

| Part | Result |
| --- | --- |
| 0. Baseline (on RC2, before the deploy) | Inventory cost $4,047.28; items in stock 39 units, 20 products; 21 items in Count Check; revenue $103.99; net profit $17.31; 4 sales; 1 count |
| 1. Signed out | All six addresses (main, `/version.json`, `/manifest.webmanifest`, `d0efa57c.`, `fd8b5dcf.`, `check-790.`) redirect to the Access sign-in. Checked by signed-out requests, not a clean browser window |
| 2. Signed in | Build `020e760-my4qxexo`; About text right; Beta label; no AI wording on Settings or the Overview; **every Part 0 figure identical**. The update notice wasn't checked (no RC2 tab was still open) |
| 3. SP-034 to SP-039 | 3.1–3.4 pass. 3.5 pass for Count Check (labels and icon) and the Sales period switch at 1366 and 1024 px; the Payouts switch not checkable (demo has no imported reports). 3.6 pass, live: a backup from Dec 25, 2:46 PM, under 24 hours old, says "yesterday". 3.7 pass. 3.8 pass; the guide's expected text for `-2` was wrong (the sale form says "Must be at least 1.", as it should): corrected. 3.9 pass (an item with 4 in stock). 3.10–3.12 pass |
| 4. Still works | 4.1 profit $15.15 shown, $15.15 expected (40 − 13.50 − 5.25 − 6.10). 4.2 no sideways scrolling at 390, 360 and 320 px for Count Check and Add item (an exact-width frame in desktop Chrome, not a phone). 4.3 all identical. 4.4 production loads, no Beta label, no `/version.json`, default branch still `281d57b` |
| New finding | **SP-041 (S3):** an unsaved Max Bid plan is lost without warning when you go to another screen (`BUG_TRACKER.md`). ChatGPT (project lead) put it in RC4 |

Not covered, carried to the RC4 testing checklist (`docs/RELEASE_CHECKLIST.md`, RC4 rows): a real
iPhone, the update notice in a tab left open on the older version, and the Payouts switches with
imported reports.

## 2026-12-26 — Release candidate 3 deployed to the private beta (`020e760`)

Luis gave the "go" for `020e760e7d777a2977c357b6e6ba8bb2bdde6739` (`claude/beta-rc-3`) on
2026-12-26 ("Deploy RC3 to beta"), after Cowork's Part 0 baseline on RC2.

**Before the deploy (a clean, detached checkout of the approved commit):**

| Check | Result |
| --- | --- |
| Commit and branches | `origin/claude/beta-rc-3` contains the approved commit; `beta` = `f5261ab`, an ancestor (10 commits, fast-forward); production `281d57b` an ancestor and unchanged |
| What changed since `f5261ab` in deploy and data code | Deploy workflow, Worker source, beta AI-guard scripts, `types.ts`, `sanitize.ts`, `storage.ts`, `backup.ts`, `store.ts`: **unchanged**. Worker: one test file only (`budget.test.ts`, SP-040) |
| `npm run check` / `npm run test:tz` (Chicago, LA, Tokyo) / `npm run test:worker` | **740/740** / **740/740** ×3 / **88/88** |
| Full browser suite (`CI=1`, 4 workers, desktop + iPhone 13) | **483 passed, 0 failed, 0 flaky**, 21 skipped (10.7 min) |
| `scripts/upgrade-check/run.sh` (Oct 28 records) / the same with old = `f5261ab` (RC2's records: 34 items, 37 sales…) | **No differences** / **no differences** |
| `scripts/version-guard-check/run.sh` / `scripts/beta-ai-guard-check/run.sh` | Passed / passed |
| `npm run build:beta` with `VITE_FEEDBACK_URL` empty | OK, 51 files, build `020e760-my4qidyi`; no AI, Worker, test or form address |

**The deploy:** `beta` fast-forwarded `f5261ab..020e760` (no force). Run 51988986908: build
passed (`version.json` `"build":"020e760-my4qxexo"`, built 18:21:43 UTC); the artifact (`dist-beta`,
ID 17928590661, `sha256:5c842829…bc721a`) was downloaded and compared with the local `build:beta`:
**51 files, identical apart from the build label, build time and file-name hashes**; no AI, form or
Anthropic strings. The deploy job waited for review; **Luis3377 approved** it (environment `beta`).
The job verified the same digest, the pre-upload check printed `address: stockpilot-beta.pages.dev,
production branch: main`, and wrangler uploaded 51 files (46 new, 5 unchanged) to `main` at
19:15 UTC; new deployment `https://d0efa57c.stockpilot-beta.pages.dev`. CI on `beta` (run
51988986935) passed.

**After the deploy:**

| Check | Result |
| --- | --- |
| Signed out (`curl`): main, `/index.html`, `/version.json`, `/manifest.webmanifest`, `d0efa57c.` (page and `/version.json`), RC2's `fd8b5dcf.`, `main.`, `check-790.` | All **`302`** to the team's `cloudflareaccess.com/cdn-cgi/access/login/…`; no app content |
| GitHub records | `beta` deployment `020e760` success (`https://stockpilot-beta.pages.dev`); `f5261ab` and `d91e75b` inactive |
| The deployed files (the artifact) served locally, in Chromium (desktop 1366×900 and iPhone 13) | Beta on the welcome screen and in the header; Settings "Version 0.1.0 (build 020e760-my4qxexo) · Private beta"; no "prototype"; no AI scanner; no "Send feedback" (no form linked yet); "Copy diagnostics" present; no sideways scroll; no page or console errors; no requests to other hosts |
| Production | Default branch still `281d57b`; `github-pages`' last deployment and last Pages workflow run both `281d57b` (2026-10-28); the site answers with the October release (no `/version.json`, which that release never had) |

Not checkable from this session: the live site after signing in. That's Cowork's RC3 retest
(`docs/beta/COWORK_RC3_RETEST_HANDOFF.md`).

## 2026-12-25 — Beta release candidate 3 `claude/beta-rc-3` (app code final at `6737a47`)

From `claude/beta-rc-2` @ `52a9558`. Fixes Cowork's RC2 retest findings (SP-034 to SP-036), its
smaller notes and the same causes elsewhere (SP-037 to SP-040). Not deployed.

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | **740/740** (was 734), build OK |
| `npm run test:tz` (Chicago, Los Angeles, Tokyo) | **740/740** in each |
| `npm run test:worker` | **88/88**, five runs in a row under load after SP-040 (it failed 1 in 3 before) |
| Full browser suite (`CI=1`, 4 workers), desktop 1366×900 + iPhone 13, on `6737a47` | **483 passed, 0 failed, 0 flaky**, 21 skipped (11.1 min). Was 463 |
| The same suite on `2a2ee2c` (before `c2e99e5`) | 481 passed, **2 failed**: `sales.spec.ts:83` both projects ("Can’t be more than 5." shown instead of "Only 5 of … are available"). Fixed in `c2e99e5` (SP-037) |
| Layout specs with GitHub's fonts (`FONTCONFIG_FILE=scripts/ci-fonts/fonts.conf`): layout, segmented-labels, form-problems | **30 passed**, 8 skipped |
| `scripts/upgrade-check/run.sh` (records saved by the Oct 28 live version) | **Passed: no differences** |
| `scripts/version-guard-check/run.sh` | **Passed** |
| `npm run build:beta` / `scripts/beta-ai-guard-check/run.sh` | OK, no AI or Worker address in the bundle / **Passed** |
| New tests that failed before their fix | `form-problems.spec.ts` (13 per project), `segmented-labels.spec.ts`, `backupStatus.test.ts` (time zones), `polish.spec.ts` quantity wording, `layout.spec.ts` discard after undoing, `sourcing.spec.ts` timer date |

Database version (2), backup format and stored records unchanged; nothing corrected silently. The
RC2 retest handoff's checks 3.1 and 3.4 are corrected to the messages RC2 really shows.

## 2026-12-25 — Release candidate 2 deployed to the private beta (`f5261ab`)

Luis gave the "go" for `f5261ab16a393763756829a4297cc1df7a830e8a` (`claude/beta-rc-2`), private
beta only, after Cowork's Part 0 baseline (records read on `d91e75b-my2j3v2t` at 1:24 PM Central).

**Before the deploy (a clean, detached checkout of the approved commit):**

| Check | Result |
| --- | --- |
| Commit and branches | `origin/claude/beta-rc-2` = the approved commit; `beta` = `d91e75b`, an ancestor (20 commits, fast-forward); production `281d57b` an ancestor and unchanged |
| What changed since `d91e75b` in deploy and data code | Deploy workflow, Worker, beta AI-guard scripts, `types.ts`, `sanitize.ts`, `storage.ts`, `backup.ts`: **unchanged**. `store.ts`: demo data's currency only. `ci.yml`: adds `test:tz`. `index.html`: manifest with credentials (SP-022) |
| `npm run check` / `npm run test:tz` (Chicago, LA, Tokyo) / `npm run test:worker` | **734/734** / **734/734** ×3 / **88/88** |
| Full browser suite (`CI=1`, desktop + iPhone 13) | **463 passed, 0 failed, 0 flaky**, 17 skipped (19.8 min) |
| `scripts/upgrade-check/run.sh` (Oct 28 records) / `scripts/version-guard-check/run.sh` | **No differences** / **14/14** |
| `npm run build:beta` with `VITE_FEEDBACK_URL` empty / `scripts/beta-ai-guard-check/run.sh` | OK, 51 files, no AI or Worker address / **10/10** |
| The live beta's records in RC2 (scratch variant of the upgrade check, old = `d91e75b`): RC1's own data plus Part 0's defect-affected records (two purchase dates May 1, 2027; two costs of $1,250.00 from `12,50`; a time entry dated Dec 25 by the evening defect) | Opening RC2 **rewrote nothing**; after a change in RC2 every old record in every group (items, sales, adjustments, counts, lots, Max Bid, sources, trips, time, planning…) identical, the three kinds of affected records as saved; an old backup restored the same. Only difference: an inventory ledger that had never started begins at the first save, which RC1 does too (`startLedger` unchanged); the beta's ledger had already started |
| Protections | The deploy workflow is unchanged (push to `beta` only, `environment: beta`, pre-upload check of the project's address and production branch). This session can't read environment settings (the proxy refuses the API path), so the evidence is the run: the deploy job waited on `beta` with **Luis3377** as required reviewer (`pending_deployments`), as on the first deploy. Signed out, all addresses `302` to the sign-in before the deploy |

**The deploy:** `beta` fast-forwarded `d91e75b..f5261ab` (no force). Run 51839463873: build
passed (734 tests, AI-off check, `version.json` `"build":"f5261ab-my3espgm"`); the artifact
(`dist-beta`, `sha256:4722fdd3…be75c`) was downloaded and compared with a local `build:beta` of the
same commit: **51 files, identical apart from the build label, build time and file-name hashes**;
no AI, Worker or form address; no test hook. Luis approved; the deploy job verified the artifact's
digest, the pre-upload check printed `address: stockpilot-beta.pages.dev, production branch: main`,
and wrangler uploaded 51 files (47 new, 4 unchanged) to `main` at 20:24 UTC; new deployment
`https://fd8b5dcf.stockpilot-beta.pages.dev`. Wrangler noted the scanner Worker's
`worker/wrangler.toml` and ignored it (as on the first deploy); the Worker was not touched.

**After the deploy:**

| Check | Result |
| --- | --- |
| Signed out (`curl -A stockpilot-check`): main, `/index.html`, `/version.json`, `/manifest.webmanifest`, an `/assets/` file, `fd8b5dcf.` (page and `/version.json`), the first deployment `6a34bb94.`, `main.`, a made-up address | All **`302`** to `stockpilot-beta.cloudflareaccess.com/cdn-cgi/access/login/…`; no app content |
| GitHub records | `beta` deployment `f5261ab` success (`https://stockpilot-beta.pages.dev`); `d91e75b` now inactive. CI on `beta` passed |
| The deployed files served locally, in Chromium (desktop 1366×900 and iPhone 13) | Beta note on the welcome screen; Beta badge; Settings "Version 0.1.0 (build f5261ab-my3espgm) · Private beta"; no "prototype"; no "Scan with AI", no AI settings; no "Send feedback"; "Copy diagnostics" present; manifest read without errors (name StockPilot, link with credentials); no sideways scroll; no page or console errors; no requests to other hosts |
| Production | Default branch still `281d57b`; `github-pages` still one deployment (Oct 28); no Pages workflow run |

Found while checking: the retest handoff expected "Early version" in the beta's Settings, but that
wording belongs to the standard build (the beta says "Private beta", as `e2e/beta-tools.spec.ts`
expects). Handoff corrected; no code change.

Not checkable from this session: the live site after signing in. That's the Cowork retest,
Parts 1 to 7 (`docs/beta/COWORK_RC2_RETEST_HANDOFF.md`).

## 2026-12-25 — Beta release candidate 2 `claude/beta-rc-2` (app code final at `0c1de32`)

From `claude/beta-rc-1` @ `4c938a7`. Fixes the first beta's QA findings (SP-018 to SP-027, and its
smaller observations as SP-032) and what turned up looking for the same causes (SP-028 to SP-031,
and SP-033 from GitHub CI). The checks ran first on `df3f863`, then again on the final app code
`0c1de32` (the full browser suite) and `ea8ba8e` (the rest; it changes only a test helper and
Markdown), with the same results. GitHub CI on `0c1de32`: 4/4 jobs passed.

| Check | Result |
| --- | --- |
| `npm run check` (typecheck, unit tests, build) | **734/734** (was 467), build OK |
| `npm run test:tz`: the whole unit suite in America/Chicago, America/Los_Angeles, Asia/Tokyo | **734/734** in each |
| `npm run test:worker` | **88/88** |
| Full browser suite (`CI=1 npx playwright test --trace off`), desktop 1366×900 + iPhone 13 | **463 passed, 0 failed, 0 flaky**, 17 skipped (20.7 min on `0c1de32`; 19.6 on `df3f863`). Was 399 |
| `scripts/upgrade-check/run.sh` (records saved by the Oct 28 live version) | **Passed: no differences** (items, sales, adjustments, counts, photos, settings) |
| `scripts/version-guard-check/run.sh` | **Passed, 14/14** |
| `npm run build:beta` | OK (272.7 kB gzip main bundle) |
| `scripts/beta-ai-guard-check/run.sh` | **Passed, 10/10** refusals |
| Stress, 4 workers: `tutorial.spec.ts:42` (desktop) and `beta-readiness.spec.ts:378` | **16/16** each after SP-030 (the guided tour failed 6 of 8 on the RC1 baseline `4c938a7`) |
| GitHub CI (`ci.yml`: unit, worker, e2e desktop, e2e mobile) | Mobile e2e red from `106bd7e` to `0e5f298`, every local run green: CI's DejaVu Sans is ~18% wider than Inter (SP-033). Reproduced with `scripts/ci-fonts/fonts.conf`; fixed in `0c1de32`: **4/4 green**. One guided-tour flake on desktop (passed on retry) traced to the `settledBox` test helper and fixed in `ea8ba8e` (SP-030 follow-up) |
| With CI's font (DejaVu Sans), mobile: `layout`, `audit-sweep`, `verify-lessons`, `tutorial`, `payouts` | **58/58** (4 failed before the fix: three narrow-phone sweeps and the 320 px payout page) |
| Guided tour after the helper fix, 4 workers | **16/16** desktop (Inter), **24/24** desktop + mobile (DejaVu Sans) |

**Written to fail first.** Each new regression test was run against the code before its fix and
failed: money input and the CSV preview (SP-018); 12-zone unit tests and Chicago/LA/Tokyo browser
tests (SP-019/020); future dates (SP-021); the manifest behind a stand-in for Access (SP-022:
refused `["/manifest.webmanifest"]`); Esc/✕/Cancel (SP-023); the beta build on narrow phones
(SP-024, with QA's numbers: Count Check 342 px at 320); net gain label (SP-025); erase with only
other records (SP-026); dialog footer gap 0 px (SP-027); typed numbers (SP-028); collector Insights
(SP-031); and the 13 polish tests (SP-032), including "notifications never cover dialog buttons".

**Coverage asked for in the RC2 brief:**

| Area | Where |
| --- | --- |
| Time zones | Unit: UTC, Chicago, Los Angeles, New York, Honolulu, Pago Pago (UTC−11), London, Kolkata (+5:30), Tokyo, Sydney, Auckland (+13), Kiritimati (+14). Browser: Chicago, Los Angeles, Tokyo. Whole unit suite: Chicago, LA, Tokyo (CI too) |
| Month-end, year-end, daylight saving | `timezones.test.ts`: every hour of New Year's Eve/Day per zone, month-end periods, US/EU/AU/NZ changeover days, Chicago's repeated and skipped hours |
| Money formats and malformed input | `money.test.ts`, `numbers.test.ts`, `inventoryImport.test.ts`, `ebay.test.ts`, `e2e/money-input.spec.ts`, `e2e/polish.spec.ts` |
| Actual beta builds, all three modes | `e2e/layout.spec.ts` (beta build on port 4176), the dialog exploration below |
| Widths 320, 340, 360, 375, 390, 430 | `e2e/layout.spec.ts`: 14 screens × 6 widths × 3 modes; page width, labels inside their buttons, header overlap, Beta label, full name from 360. Passes with Inter and DejaVu Sans |
| Install behind the sign-in | `e2e/install.spec.ts` (stand-in for Cloudflare Access; the browser's own manifest reader) |
| Financial integrity | Every existing finance suite unchanged and passing (profit, lots, close, year-end, planning, reconcile, proven cases); SP-025 label |
| Backup compatibility and restore | Backup round-trip tests (unchanged), the browser backup/restore tests, the upgrade check |
| Existing customer data | Upgrade check with real Oct 28 data; database version 2 and the backup format unchanged; no migration; future-dated records saved earlier still open and edit (`futureDates.test.ts`) |

**Exploration (not kept as tests):** on the beta build at 320 px, every dialog reachable with one
click from 13 screens, in all three modes with demo data: no content outside the panel and no
overlapping controls (a first pass flagged fields scrolled under the footer; clipped to the
scroll area, none). A wording sweep as a collector without sales led to SP-031. The same crawl,
repeated with a check that each button's text fits it, with both fonts, found Count Check's
"Everything" spilling into "A category" at 320–360 px and, with DejaVu Sans only, the Planning
"Adjustment" choice (SP-033); after the fix, clean in all three modes with both fonts.

**Existing tests changed (none weakened):** `count.spec` and `beta-tools.spec` expect the new
wording ("No count yet", "Early version"; beta-tools also checks "prototype" is gone); seven tests
that cancel a form after typing now answer "Discard what you’ve typed?" (`cancelAndDiscard`); the
phone width checks compare `scrollWidth` with `clientWidth`, which is stricter (it found SP-029);
the guided tour measures the lesson box once settled (still for 300 ms), with the same assertion;
the demo-records test waits for the Sales page; six unit tests' clocks match their records
(SP-021); the narrow-phone sweep and `buttonsInside` also check that button text fits (stricter).

**Not checked here:** the live beta after signing in, a real iPhone, a real install behind the
real Access. Those are the Cowork retest (`docs/beta/COWORK_RC2_RETEST_HANDOFF.md`) after a deploy.

## 2026-12-25 — First beta deploy: checks on the approved commit `d91e75b`

Luis gave the "go" for `d91e75b71e827c4a3cc88fdb811866c1baa4f486` (`claude/beta-rc-1`), private
Cloudflare beta only. Everything below ran on that exact commit, in a clean detached checkout.

| Check | Result |
| --- | --- |
| Commit and history | `origin/claude/beta-rc-1` = the approved commit; production `281d57b` is an ancestor; app code identical to the fully tested `6d1e91b` (only tests, the deploy workflow's pre-check and Markdown differ); GitHub CI on it: 4/4 passed |
| `npm run check` | **467/467**, build OK |
| `npm run test:worker` | **88/88** |
| Full browser suite (`CI=1`, desktop + iPhone 13) | **399 passed, 0 failed, 0 flaky**, 11 skipped (17.6 min) |
| `scripts/upgrade-check/run.sh` | **Passed: no differences** |
| `scripts/version-guard-check/run.sh` | **Passed, 14/14** |
| `npm run build:beta` with `VITE_FEEDBACK_URL` empty (as in the workflow today) | Exit 0; `version.json` build `d91e75b-…`; no AI address in the output; 51 files, 1.5 MB |
| `scripts/beta-ai-guard-check/run.sh` | **Passed, 10/10** refusals |
| Cloudflare API field names used by the workflow's pre-upload check | Cloudflare's API reference shows `subdomain` as the full host (`"helloworld.pages.dev"`) and `production_branch`: matches the check |
| Signed-out requests from this session (`curl -A stockpilot-check`) | `https://stockpilot-beta.pages.dev/`, `/version.json` and `https://check-123.stockpilot-beta.pages.dev/`: all **`302`** to `stockpilot-beta.cloudflareaccess.com/cdn-cgi/access/login/…` |
| GitHub, read-only | No `beta` branch; `beta` environment: 0 deployments; `github-pages`: 1 deployment (`281d57b`, Oct 28); the beta workflow had never run. The environment's settings can't be read by this session's GitHub access: Cowork verified them in the browser on 2026-12-24 (reviewer Luis3377, admin bypass off, branch `beta` only, both secret names) |

**Deploy:** `beta` pushed at `d91e75b` (2026-12-25). Run 51729293899: build job passed
(typecheck, 467 unit tests, `build:beta`, AI-off check; built `version.json`
`"build":"d91e75b-…"`); the deploy job waits on the `beta` environment, reviewer **Luis3377**
(read from the run's pending deployment). Luis approved the run; it **completed successfully**
at 05:19 UTC:
- **Pre-upload check:** `address: stockpilot-beta.pages.dev, production branch: main` (the secrets
  were masked in the log).
- **Upload:** "Uploaded 51 files" to the production branch (`main`); the new deployment's own
  address is `https://6a34bb94.stockpilot-beta.pages.dev`. GitHub records one `beta` deployment
  (`d91e75b`, status success, `https://stockpilot-beta.pages.dev`). CI on `beta` passed too.

**After the deploy (2026-12-25):**

| Check | Result |
| --- | --- |
| Signed out (`curl -A stockpilot-check`): main, `/index.html`, `/version.json`, `/manifest.webmanifest`, an `/assets/` path, the new deployment's address (page and `/version.json`), `main.`, and a made-up address | All **`302`** to `stockpilot-beta.cloudflareaccess.com/cdn-cgi/access/login/…`; no app content in any response |
| The deployed artifact (`dist-beta`, downloaded from the run) | 51 files; `version.json` build **`d91e75b-my2j3v2t`**; no AI address; no feedback-form address (`BETA_FEEDBACK_URL` not set yet); no test hooks |
| Those exact files served locally, in Chromium (desktop 1366×900 and iPhone 13) | Beta note on the welcome screen; **Beta** badge in the header (on the phone, the visible one of two); no "Scan with AI" on Overview or Inventory; no AI scanner settings; Settings shows "Version 0.1.0 (build d91e75b-my2j3v2t) · Private beta"; no "Send feedback"; "Copy diagnostics" present; no sideways scroll; no page or console errors; no requests to other hosts |
| Production | Default branch still `281d57b`; `github-pages` still one deployment (Oct 28); no production workflow run |

Not checkable from this session (needs the owner's sign-in): the live site after signing in. That's
the first part of `docs/beta/COWORK_POSTDEPLOY_TEST_HANDOFF.md`.

**Infrastructure (Cowork + Luis, 2026-12-24), from Cowork's report:** production gate on
`github-pages` (reviewer Luis3377, admin bypass off, branch list unchanged); Zero Trust Free, team
`stockpilot-beta`, One-time PIN, no charge; Pages project `stockpilot-beta` (Direct Upload,
production branch `main`) with only the placeholder, byte-identical to the handoff's; two Access
applications (`stockpilot-beta.pages.dev`, `*.stockpilot-beta.pages.dev`) sharing one reusable
policy with one email, One-time PIN only, instant sign-in, 1-month sessions; signed out, main,
preview, a made-up address, `/index.html`, `main.` and `/version.json` all showed the sign-in;
after sign-in, the placeholder; token Pages-Edit-only for this account, expiring 2027-03-24;
`beta` environment with reviewer, `beta`-only branch rule and both secret names. The scanner
Worker was not opened or changed.

## 2026-12-24 — Beta release candidate `claude/beta-rc-1` @ `6d1e91b`

Every check named in the Dec 24 infrastructure handoff, run on the exact candidate commit
`6d1e91b` (working branch `9140858` + `claude/beta-rc-prep` + version guard), in this cloud session
(4 CPUs). Local only: nothing was pushed or deployed. Logs were kept in the session's scratch
folder.

| Check | Command | Result |
| --- | --- | --- |
| Git history | branch tips vs `origin`, ancestry | Matches the handoff: `281d57b` (production) → `a9bade8` (#15) → `9140858` (#16); `claude/version-guard` `07a44ec` lacked only `9140858`; no `beta` or `main` branch; 95 commits since production, all by Claude |
| Typecheck, unit tests, build | `npm run check` | **467/467** unit tests (43 files), build OK |
| AI backend tests | `npm run test:worker` | **88/88** (8 files); no AI service called |
| Full browser suite | `CI=1 npm run test:e2e -- --trace off` (desktop + iPhone 13) | **399 passed, 0 failed, 0 flaky, 11 skipped** (16.8 min), exit 0. 410 tests, including the version-guard spec and the beta-build tests |
| Upgrade check | `scripts/upgrade-check/run.sh` | **Passed: no differences.** Records saved by `281d57b` open unchanged (1,072 fields: 29 items, 33 sales, an adjustment, a count), after a change, and from an old backup; the database is now version 2 |
| Version-guard check | `scripts/version-guard-check/run.sh` (real `281d57b` build + candidate, one origin, throwaway profile) | **Passed, 14/14**, no page errors |
| Beta build | `npm run build:beta` | Exit 0; `version.json` build `6d1e91b-…`; no AI address in the output |
| Beta refuses paid AI | `scripts/beta-ai-guard-check/run.sh` (10 real builds, made-up address) | **Passed, 10/10**: refused from the environment, `.env.local`, `.env.beta.local`, with `VITE_CHANNEL=production` (SP-016), `VITE_CHANNEL=beta` in production mode, test hooks, and via `npm run build:beta`; refused builds write nothing and never repeat the address |
| Deploy workflow pre-upload check | `3119ff3` (after the tested commit; app code identical): the step's script run with a stubbed `curl` and three fixtures, no Cloudflare call | Goes ahead for `stockpilot-beta.pages.dev` + `main`; **stops before uploading** for production branch `production` or address `stockpilot-beta-4xa.pages.dev`; prints only the address and branch |
| Quick checks after the workflow commit | `npm run check`, `npm run build:beta`, `scripts/beta-ai-guard-check/run.sh` on `3119ff3` (the commit after it only adds these records) | 467/467; beta build `3119ff3-…` OK; **10/10** refusals |

**After pushing (owner's OK), GitHub CI:** `claude/beta-rc-1` @ `8c3925b`: all 4 jobs passed
(unit/build, scanner backend, browser suite desktop and iPhone 13). `claude/beta-rc-prep` @
`6b8905c`: the iPhone 13 browser job failed the demo-mode accessibility sweep, attempt and retry
(**SP-017**, test timing). Reproduced locally with a throwaway test: switching to dark and checking
at once flagged the same period buttons in 1 of 5 runs, never after the fade; in the sweep's own
sequence the buttons were still fading at check time in 4 of 5 runs. After the fix (`f807c2c`):
nothing fading at check time in 20/20 runs; the demo-mode sweep **20/20** on iPhone 13
(`--repeat-each=20 --retries=0`); `e2e/audit-sweep.spec.ts` on both projects 21 passed, 1 skipped.

**Defect found while verifying: SP-016** (fixed in `b0a5b31`, before the candidate). Before the
fix, `VITE_CHANNEL=production VITE_SCAN_API_URL=… vite build --mode beta` exited 0 with the AI
address in the bundle. See `BUG_TRACKER.md`.

**Docs checked against Cloudflare's current documentation (2026-12-24):** Pages known issues
(Access on the `*.pages.dev` domain: enable the access policy, remove the wildcard, enable it
again, expect two policies); preview deployments (the Pages setting alone protects previews
only); Zero Trust setup (payment details required on the Free plan); one-time PIN (no longer
added automatically to new organizations).

## 2026-12-21 — Beta tools, backup checks, version guard (after the owner's decisions)

| Run | Scope | Result |
| --- | --- | --- |
| `npm run check` | working branch `e3f8c0e` | 455/455 unit (incl. backup verification, diagnostics, update check, restore read-back), build OK |
| New browser specs | `e2e/beta-tools.spec.ts`, `e2e/error-boundary.spec.ts` (emergency backup, diagnostics), both projects | 30/30 passed; save-again (storage full simulated) 2/2 |
| Beta build guard | `VITE_SCAN_API_URL=… vite build --mode beta` | Refused with the intended error (exit 1); a normal beta build writes a valid `version.json` |
| 320 px phone + WCAG 2.2 | New "small phone (320 px wide)" sweep (mobile, business sample); `wcag22aa` added to every axe check; a one-off target-size scan | Passed; no target-size violations |
| First-screen time (`scripts/perf/first-load.mjs`) | iPhone 13 profile, CDP throttling, `dist` served locally | Fast 4G + 4× slower CPU: 587 / 621 / 716 ms (median 621 ms); slow 3G + 6× CPU: ~6.8 s; ~273 kB transferred. Decision: no further code splitting (marginal gain; dialogs would wait on fetches) |
| **Full suite #5** | `07810e8`, `CI=1`, both projects, 406 tests | **391 passed, 4 failed, 11 skipped** (16.8 min). All 4 failures = **SP-015** (the new backup check rejected backups of items added with the form; data and trust specs, both projects). No other failure; no WCAG 2.2 finding |
| SP-015 retest | `e3f8c0e`: `data`, `trust`, `beta-tools` specs, both projects | **60 passed**, 2 skipped; unit regression test fails without the fix, passes with it |
| **Version guard** (branch `claude/version-guard`, `926da14`) | `npm run check` | 461/461 unit (6 new, fake-indexeddb), build OK |
| | `e2e/version-guard.spec.ts`, both projects | 4/4 passed (waiting screen and "replaced" screen, both axe-clean incl. WCAG 2.2) |
| | `scripts/version-guard-check/run.sh`: real `281d57b` build + this build, one origin, throwaway profile | **Passed**, 14/14 checks, no page errors |
| | `scripts/upgrade-check/run.sh` on the guard branch (database now version 2) | **Passed**: no differences (1,072 fields after opening, after a change, after an old backup restore) |
| **Full suite #6** | `926da14` (guard branch = working branch + guard), `CI=1`, both projects | **399 passed, 0 failed, 0 flaky, 11 skipped** (16.4 min), exit 0. Includes SP-015's fix and the new version-guard spec; covers every commit on the working branch |

## 2026-12-20 — Phase 6: dependency patch (SP-004), screens loaded on demand (SP-005)

| Run | Scope | Result |
| --- | --- | --- |
| `npm audit` | app and `worker/` after Vite 8.4.4 and wrangler 4.176.0 | **0 vulnerabilities** in both |
| `npm run check`, worker tests | typecheck, unit, build | 439/439 unit, build OK; worker 88/88 |
| Build size | `dist/` after splitting | First load: one 868 kB entry chunk (**262 kB gzip**, was 1,302 kB / 369 kB); 43 screen chunks load on first visit (largest: Insights, 104 kB / 31 kB gzip) |
| **Full suite #4** | `CI=1`, both projects, 384 tests, incl. the new "screen couldn't be loaded" test (aborts a screen's file, then reloads) | **374 passed, 0 failed, 0 flaky, 10 skipped** (16.1 min), exit 0 |
| **Upgrade check** (rerun on the final code) | Live `281d57b` data → this build, same origin and profile | **Passed**: no differences after opening, after a change, or after restoring an old backup |

The first attempt at suite #4 did not start: Vite 8.4 added a per-project process lock, and a
leftover `vite preview` (and, in every run, the second test server) tripped it. Test servers and
the upgrade check now pass `--bypass-lock`; `--strictPort` still guards the ports.

## 2026-12-20 — Phase 4: the two historical flaky tests (SP-001, SP-002)

Stress runs on iPhone 13 (`--repeat-each`, `--retries=0`, 4 workers):

| Run | M3 (SP-001) | Guided tour (SP-002) |
| --- | --- | --- |
| Baseline (`e1863e8`) | 25/25 | **23/25** (2 failures: "headline should not be covered") |
| First attempt (retry coverage + flip sheet) | 40/40 | **30/40**, worse; reverted |
| Second attempt (re-decide the sheet while settling, any movement) | **0/40** | 40/40; broke M3 |
| **Final fix** (re-decide only when the box covers every control it must leave free; covered check resets per visit) | **40/40** | **40/40** |

**Full suite #3** with the final SP-002 fix and the richer demo (`CI=1`, both projects, 382 tests):
**372 passed, 0 failed, 0 flaky, 10 skipped** (14.6 min).

Diagnosis: a temporary spec sampled the lesson box, the cards and `scrollY` every 100 ms and
logged every `scrollIntoView` call. See SP-002 in `BUG_TRACKER.md`.

## 2026-12-20 — Phase 5/6: richer demo, upgrade check

| Run | Scope | Result |
| --- | --- | --- |
| Demo-related specs with the new demo (SP-009) | `audit-sweep` (incl. new demo sweep, light + dark), `data`, `navigation`, `tutorial`, `beta-readiness`, `verify-lessons`; both projects | **146 passed, 0 failed, 4 skipped** (6.9 min) |
| Unit tests | all, incl. new demo showcase test | 439/439 |
| **Upgrade check** (`scripts/upgrade-check/run.sh`) | Live `281d57b` saves realistic data with its own code (29 items, 33 sales, a count, an adjustment, value history) → new build on the same origin and profile | **Passed:** 1,072 fields identical after opening, nothing rewritten before the first change, all intact after a change, settings kept; an old backup file restores identically; no page errors |

## 2026-12-20 — Phase 4: defects from the full run, error screens

| Run | Scope | Result |
| --- | --- | --- |
| Full suite #1 (Phase 2/3 changes, before commits) | `CI=1`, both projects, 362 tests | **351 passed, 1 flaky, 10 skipped** (13.3 min), exit 0 |
| Targeted: new and affected specs | `error-boundary`, new `inventory` tests, banner tests | 30/32 first try; 2 failures were the test's own locator (two "Close" buttons), fixed → all pass |
| SP-013 proof | New form-reset test against the **old** `StockDialog` | **Fails** (received "2", the previous form's value), passes with the fix |
| **Full suite #2 on `d0301f0`** (all fixes committed) | `CI=1`, both projects, 380 tests; `npm run check` first | **370 passed, 0 failed, 0 flaky, 10 skipped** (13.0 min), exit 0; unit 438/438 |

The flaky test in run #1 was `inventory.spec.ts:187` [desktop] ("43" for "3"). It was traced to a
real race in nine forms (SP-013), not to the test.

## 2026-12-20 — Phase 3: every screen, every mode, with a realistic business

**Method.** Two new test assets:

- `e2e/fixtures/sampleBusiness.ts` builds a realistic backup **with the app's own domain
  actions**, dated relative to today, for each mode: 13 items (one at $0 cost), 13 sales on
  eBay, Mercari, Poshmark, Facebook, Depop and in person, a restock (cost averaging), a damage
  adjustment, a $120 estate-box bulk lot with buyer's premium and gas split 180/90/90, a draft
  storage-unit bid plan and a bought electronics-pallet plan with two sales, two sources, a
  sourcing trip with gas and time entries, the sanitized eBay transaction and payout fixtures, a
  completed count, a finalized month, a 25% tax reserve with a deposit, a savings goal and an
  upcoming obligation.
- `e2e/audit-sweep.spec.ts` restores that backup through onboarding's *Restore a backup* (the
  real path a user takes) and visits **every route** (26 screens with data in each mode, plus 14 empty and missing-record screens).
  On each screen it fails on: an uncaught page error, a console error, no `h1`, an unexpected
  "not found", sideways scroll, or an axe WCAG 2.1 A/AA violation. It also covers the empty app,
  detail links whose record doesn't exist, and dark mode. It saves a screenshot of every screen.

**Results.**

| Run | Result |
| --- | --- |
| First sweep (before fixes) | Failed: missing-record pages had no `h1` (SP-010); dark mode failed contrast on 13 screens (SP-003) |
| After fixes: `audit-sweep` + `trust` + `tutorial` specs, both projects | **85 / 85 passed** (4.1 min) |

**Hand-checked figures** (from the iPhone screenshots, recomputed by hand from the fixture):

| Screen | Shown | Check |
| --- | --- | --- |
| Storage unit #214 bid plan | Max bid $481.44 | Largest whole-cent bid with bid + 10% premium + 7% tax ≤ net ÷ 1.8 |
| Electronics pallet (Predicted vs. actual) | Realized $77.23 | Two sales' net minus their share of $175 |
| Lot performance (estate box) | Projected $387, +$51 (+15.18%) | Sum of estimates vs. predicted; $10.27 not yet recovered |
| Max Bid quick estimate | $178.50, net $285.60 | Defaults: 100% resale, 20% unsold, 15% fees, ROI 100% |
| November Controller's Report | Revenue $566.00, COGS $230.63 | Matches Sales & Profit for November |
| Financial Planning | Reserve $55.13 | 25% × $220.50 recorded December profit |

One apparent discrepancy (December cost of goods $106.00 vs. $104.75 by hand) was traced to the
**fixture**: it recorded a sale *before* a back-dated restock. A sale captures the item's cost
when it's recorded (documented behaviour), so the app was right. The fixture now records events
in date order.

**Visual review** (light, dark, desktop and iPhone): layouts hold, no clipped text or overlapping
controls. Two polish findings filed: SP-011 (photo placeholder) and SP-012 (device notice size).

## 2026-12-20 — Phase 2: independent verification of the PR #15 tutorial fixes

**Method.** A new spec, `e2e/verify-lessons.spec.ts`, written independently of the existing
tutorial tests. A generic walker completes each lesson like a person: real answers in field steps
(e.g. 4 × $7.25, a $23.45 sale with $3.17 fees, a $1,000 lot at 50% ROI, a $15.50 card worth $42), a
tap on the control for action steps, Next on look steps. On **every step of every lesson** it checks:
the control is found, on screen and uncovered; every lesson-box button is inside the screen; no
sideways scrolling; no template mistakes in the text (`undefined`, `NaN`, `null`…). Figures quoted by
lessons are checked against values **worked out from first principles in the test**, not from the
app's engine, and against the figures on the page. Practice isolation is checked on the **raw
IndexedDB records**: the real (or demo) dataset must be byte-identical after every lesson, no demo
dataset may appear, non-tutorial settings must not change, and a backup made afterwards must hold no
practice records.

| Test (desktop 1366×900 and iPhone 13) | Lessons | Result |
| --- | --- | --- |
| Small business: every lesson | 16 (all but the AI scanner, which is off in the standard build) | ✅ |
| Reseller: every lesson | 16 | ✅ |
| Collector: every lesson | 12 (+4 sales lessons correctly marked unavailable with a reason) | ✅ |
| Demo data untouched by 8 practice lessons | 8 | ✅ |
| Reload mid-form → resumes in practice at "open form" → completes | 1 | ✅ |
| Small phone (320 px): last step incl. a long "Next: …" button fits | 1 | ✅ |
| AI build (mocked): scanner lesson in all 3 modes, no request sent | 1 × 3 | ✅ |

**All 17 lessons** ran to completion in every mode that can run them. Result: **18/18 passed** (2.1 min)
after fixing two defects found by the first run (SP-006, SP-007). The existing `tutorial.spec.ts`,
`beta-readiness.spec.ts` and `scanner.spec.ts` still pass with the fixes (127/127).

**Financial figures confirmed** (lesson text = page = independent calculation):

| Lesson | Independent calculation | Result |
| --- | --- | --- |
| Add a product | 4 × $7.25 = $29.00 inventory cost | ✅ |
| Record a sale | $23.45 − $8.00 − $3.17 = $12.28 profit; margin 52.4%; ROI 153.5% | ✅ text and cards |
| Max Bid | $1,000 × 80% sold × 85% after fees = $680 net; ÷ 1.5 = $453.33 | ✅ text and page |
| Bulk lots | $100 × 150/200 = $75, × 50/200 = $25 (75%) | ✅ text and lot page |
| Payouts (illustrative) | $120.00 − $15.60 = $104.40; − $100.35 = $4.05 | ✅ arithmetic consistent |
| Monthly Close (N4) | $0 + $24 (3 × $8) − $8 = $16 expected = $16 records, verified | ✅ text and roll-forward |
| Predicted vs. actual (N3) | Plan: $200 × 80% × 85% = $136 net, ÷ 1.5 = $90.66 allowed, $45.34 profit. Sold $130 − $64 cost (radio $24, speaker $16 from $80 split 120:80) − $13 = $53 realized. Projected net $117 + $136 × 40/200 = $144.20; profit $64.20; +$18.86 (+41.6%) = +$10.66 paid less + $8.20 net proceeds; sold-price gap $130 vs $160 (−18.75%) | ✅ text, realized card and profit row; reasons sum to the cent; direction word "ahead of" |

**PR #15 items confirmed:** N1 (covered by existing tests, passing), N2, N3, N4, N5 ("Next on your
path" names the same lesson as the button), M2 (both headline cards highlighted, checked by count),
M3/M4/M11/L3 (reachability checks on every step), L7, L11, L13 (existing tests passing), practice
data isolation (raw-record check, stronger than the existing figure checks).

## 2026-12-20 — Baseline at a9bade8 (session 1)

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | ✅ Pass |
| Unit tests | `npm test` | ✅ 438/438 (38 files) |
| Build | `npm run build` | ✅ Pass. One JS chunk 1,302 kB (369 kB gzip), over the 600 kB warning limit (SP-005) |
| Worker tests | `npm run test:worker` | ✅ 88/88 (8 files) |
| Dependency audit | `npm audit` | ⚠️ Production: 0. Dev: Vite critical, wrangler/miniflare/ws high (SP-004) |
| Browser suite | `CI=1 npx playwright test --trace off` | ✅ 320 passed, 10 skipped (viewport-specific by design), 0 failed (9.3 min) |

### CI history review (GitHub Actions, 58 runs)
- Final commits of every PR branch pass CI.
- **Intermittent failures** (same commit passed on another trigger): `beta-readiness.spec.ts:279`
  M3 [mobile] (runs 44021746109, 44022983850) and `tutorial.spec.ts:42` [mobile] (run
  44022983850, flaky). Filed as SP-001 and SP-002.
- Other historic e2e failures (payouts, sourcing, scanner, assistant, insights) were on
  intermediate commits and were fixed before each branch's final commit. They don't recur at a9bade8.
