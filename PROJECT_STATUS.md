# Project status

_Last updated: 2026-12-28 (voice-in-chat groundwork on `claude/ask-results` @ `189fd5b`, not deployed; stage voice verified; stage continuity prepared on `claude/ask-owner-continuity` @ `70b29c0`, unpushed; earlier: owner-only AI test stage chat uploaded after Luis's approval, voice off; continuity candidate `claude/ai-next` @ `0f7adb9`, not uploaded; before that: stage closed live and verified by Cowork at its own address; price-paid database guard built on `claude/price-paid` @ `9784da9`, not shipped; continuity server side built and switched off on `claude/ai-core` @ `dda4b3d`; live beta still `12e628e`)_

## Voice inside the chat: results type and groundwork (`claude/ask-results`) · 2026-12-28

- **Luis's direction after his live call** (147 s, Dec 27, 9:25 PM CT), relayed by Cowork: live
  voice inside the normal chat, whole turns, results as tables and cards while it speaks a short
  summary, actions on each card, one conversation for voice and text including "the second one", a
  compact voice bar.
  - **Approved:** free development and simulated tests only.
  - **Not approved:** "No additional paid calls, spending, deployments, tester access or real
    inventory transmission without my separate approval."
  - He sees Cowork's mockup before the screen is final.
- **`claude/ask-results` from `a8e79f0`:**
  - `9872895` publishes the results type (`src/ai/assistant/results.ts`), so ChatGPT can build
    against it.
  - `85e4dc4` adds the instructions and the call's lookup budget.
  - `189fd5b` records the checks.
  - What it holds:
    - a typed, versioned result for every local lookup, from our own calculations and record IDs,
      with local card actions;
    - `stock_list` (every out-of-stock item) and `profit_summary` (one round);
    - `pick_from_list` for "the second one", shared by voice and text;
    - instructions: main point, no tables read aloud, screen only with `on_screen`;
    - a call budget of 6 lookups plus 1 every 20 s, in place of 12;
    - the spec `docs/ai/ASK_RESULTS.md`, with typed text in a call and a draft consent for saving
      spoken turns (`2027-01-v4`, off).
  - Not deployed. Its Worker changes (tools and instructions) need a new upload, and so Luis's go.
- **ChatGPT** builds the screen (`live.ts`, `src/pages/ask`, CSS) against `9872895`.
- **Decision to confirm (Cowork or Luis):** `profit_summary` compares this month with the same days
  last month, as the dashboard does: +$348.60 on the demo. On Dec 27 Luis heard +$303.69, which was
  against all of last month.
- **Still waiting:** Luis's go for stage continuity (`claude/ask-owner-continuity` @ `70b29c0`,
  unpushed to the deploy branch).

## Owner test stage voice verified; stage continuity prepared · 2026-12-28

- **Stage voice is verified by Cowork:** chat and voice on, attachments and real records off, 300
  seconds a day and 900 a month, 0 used. Luis has the call script.
- **Stage continuity is prepared, not pushed:** `claude/ask-owner-continuity` @ `70b29c0` (app
  `59e783a`, consent `2027-01-v2`, continuity on, attachments off, the same limits and voice
  minutes).
  - `docs/OWNER_STAGE_CONTINUITY.md` says in plain words what `59e783a` changes at the test address
    compared with `80cd568`, including the price-paid database guard, and why it can't reach the
    beta's or production's data.
  - The full browser suite and the rehearsal pass on it.
  - Luis is asked once voice passes. On his own words, that same commit is pushed to
    `claude/ask-owner-deploy`.
- **ChatGPT:** Cowork saw `attachments.spec.ts:403` fail once on `36a1620` alone (12/12 on repeat),
  and ChatGPT is looking for the cause. It passed in my full run on `59e783a`.

## Owner test stage voice uploaded; `claude/ai-next` @ `59e783a` · 2026-12-28

- **Stage voice:** Luis approved live voice at 8:28 PM CT, relayed by Cowork. His words: "I approve
  enabling paid live voice for my account only, using demo inventory, with the proposed 5-minute
  daily and 15-minute monthly limits within my existing spending limits."
  - Pushed: `claude/ask-owner-deploy` @ `f3330ef`, with only the stage file changed and the same
    app `80cd568`.
  - Run 52210294210: Luis approved it and the upload succeeded (voice 5 minutes a day, 15 a
    month). Cowork checks it next.
  - Real inventory, tester access and attachments stay off.
- **Stage chat result (Cowork):** six real questions, all answers matching StockPilot's figures. The
  ledger's 968 micros agree with OpenAI's $0.00097. Two follow-ups are fixed in `claude/ai-next`:
  - SP-065: cache writes priced, and holds use that higher rate;
  - SP-066: restock order, out of stock first.

  QA_RESULTS explains how to settle 968 against Cowork's 895.
- **`claude/ai-next` @ `59e783a`** is one build for Cowork to test. It contains:
  - continuity (off);
  - ChatGPT's attachments preparation `36a1620` (off; consent v3; demo only), which I reviewed and
    agree with;
  - the price-paid guard;
  - SP-063, SP-065 and SP-066;
  - continuity on only with consent v2 or v3.
- **Next, after voice passes:** continuity as its own stage (Luis's order), then photos, receipts
  and invoices (`docs/OWNER_STAGE_ATTACHMENTS.md`). Both need a new reviewed app, its own go and run.

## Owner test stage chat live; `claude/ai-next` @ `9191b3f`; attachments stage drafted · 2026-12-28

- **Stage chat is live and verified by Cowork:** chat on; voice, attachments and real records off;
  limits $0.50/$3; $0 used; signed-out visitors stopped by Access. Luis is testing it on demo data.
  Stage voice waits until text works and Luis gives his own words.
- **`claude/ai-next` @ `9191b3f`:** the browser's quote fix (SP-063: the contract's wording, no
  control characters, a test over every shared example) is committed there at Cowork's request.
  Cowork runs everything on it.
- **Draft for Luis: an owner-only attachments stage,** `docs/OWNER_STAGE_ATTACHMENTS.md`.
  - What has to be built first: ChatGPT's `codex/ai-attachments-owner`, a new consent version, and
    a new reviewed app, which is a one-way move for that address because of the price-paid guard.
  - Cost: about $0.001 a photo and $0.0003 to $0.0005 a page; holds of $0.0032 a photo and $0.0114
    a 10-page invoice.
  - Kept inside $0.50 a day by the per-request hold and a proposed 20 documents a day.
  - OpenAI's retention: inline with `store: false`, so no stored files; abuse logs up to 30 days;
    flagged images kept for review.

## Owner test stage chat: uploaded; continuity candidate `claude/ai-next` · 2026-12-28

- Luis's go, 7:40 PM CT, relayed by Cowork: "Yes, I approve enabling paid AI text chat for me only,
  using demo inventory, within the existing spending limits. Keep the $0.50 daily and $3 monthly
  personal limits, along with the $1 daily and $5 monthly overall limits." Voice stays off.
- `claude/ask-owner-deploy` @ `c9c2c10` "Ask owner stage: chat, app 80cd568" (same reviewed app).
  Run 52204442515: Luis approved it and it succeeded (all six secrets present, voice 0 minutes).
  Cowork checks it in the browser.
- What stage voice needs, for after chat works: `docs/OWNER_STAGE_VOICE.md`.
- **Continuity candidate `claude/ai-next` @ `0f7adb9`**: ChatGPT's browser side `1b98f33` +
  `claude/ai-core` @ `2bfe381` + `claude/price-paid` @ `9784da9`, with the real Worker checking quotes
  in the browser tests. Unit 946 + 302, full browser suite 701 passed (one flake, SP-064, fixed). The
  review found SP-062 (the gateway refused a quote of drafts alone; fixed in `2bfe381`) and SP-063
  (the browser's quote wording and control characters; ChatGPT's files, tested diff sent). Nothing
  from it is uploaded; a later owner stage needs its own review, consent version and go
  (`docs/OWNER_STAGE_VOICE.md`).

## Owner test stage closed live; guard and continuity built · 2026-12-28

**Stage closed is live and verified (Cowork).** Run 52190274806 succeeded on its second try (the
first stopped safely: Luis approved just before his Cloudflare token was saved). Build
`80cd568-my6i0xvv` at its own address behind Cloudflare Access, Luis only. Cowork checked:
- signed out goes to the Access sign-in;
- status says `enabled: false`, `not_configured`;
- chat answers 503, nothing is spent;
- real records are off, voice is at 0 minutes, and no OpenAI key is set.

Cowork is asking Luis for a go for stage chat. **Claude doesn't touch `claude/ask-owner-deploy`
until Cowork relays his words.** Cowork's full browser suite passed on `codex/ai-full` @ `93fd13f`
(684 passed, 0 failed, 22 skipped); it stays off the owner address for now.

Built today, free branch work, nothing deployed:
1. **Price-paid database guard,** `claude/price-paid` @ `9784da9` (`docs/PRICE_PAID_GUARD.md`):
   - database version 3 on a browser's first save of records older builds would damage, written
     inside the upgrade;
   - 12 unit tests, and a real two-tab check against the live beta `12e628e` (17 checks,
     `scripts/price-paid-guard-check/run.sh`);
   - the version-guard check against `281d57b` and the upgrade check still pass;
   - full browser suite: 569 passed, 0 failed, 21 skipped, no retries (19.2 min, on `df0e963`; `9784da9` then changed only how the database is reopened, and the two-tab check passed again on it).
   **Shipping it is Luis's decision**, because it can't be undone in a browser.
2. **Receipt fields count as backup version 2** (review note 1), in the same commit:
   `sourceDocument` and `sourceIdentifier` make a backup version 2, which older builds refuse.
   Trial-merged into `codex/ai-full` @ `93fd13f`:
   - clean merge, 940 unit tests pass;
   - an equal-split receipt lot made through ChatGPT's review path now makes a version-2 backup,
     and `12e628e` refuses it;
   - browser specs in the merged tree: `attachments`, `lots`, `restore-drill`, `version-guard` and `ask-gateway`, desktop + iPhone 13: 90 passed, no retries (the receipt save in the AI build is the first save that raises the database).
3. **Continuity between voice and text, server side,** `claude/ai-core` @ `dda4b3d` (contract §12):
   - switched off (`AI_CONTINUITY_ENABLED = "false"`);
   - 23 new tests, 292 Worker tests in all;
   - ChatGPT builds `quote.ts` and the browser side against the shared test vectors.
   Turning it on needs a new consent version and Luis's go.

## Owner-only AI test candidate, price paid, receipts · 2026-12-27 (evening)

Luis approved (3:59 PM CT) price-paid splitting as the default for receipts and invoices, with
equal splitting kept and per-line review, and the owner-only AI test plan: $1 a day, $5 a month,
demo records, text first, then voice. He wants to be asked separately before any deployment or
paid service. **No upload, GitHub environment, key or paid call has been made.**

- **Owner-test candidate: `claude/ask-owner` @ `80cd568`, frozen.** That is `72a2691` + ChatGPT's
  `ee61dda` (30-day retention notice, Interrupt from audio levels, Erase all data clears saved
  chats). Claude: approve. Checks passed: 890 app and 249 Worker tests, the builds and the
  rehearsal. Cowork is running the full browser suite. Details in `QA_RESULTS.md`.
- **Price paid: `claude/price-paid` @ `ead75cc`** (on the live beta `12e628e`). The engine, the
  lot page and the edit form, plus hand-set costs that must add up. A backup with a price-paid lot
  is version 2, which older builds refuse. The names for ChatGPT's receipt screen are in
  `docs/BULK_LOTS.md`.
- **`claude/ai-core` @ `8563bfe`:**
  - the extract route, off by default (`b2d04e4`, 267 tests);
  - long purchase lists drafted in rounds of 20 (`f5b1106`, 269 tests);
  - attachments revision 2 (proposed): a compact model schema, line kinds for refunds,
    completeness, and batches of 25, because one answer holds only about 15 lines today;
  - the continuity proposal, agreed for after the first owner test.

**Next:**
1. Cowork's browser suite verdict on `80cd568`; then, only with Luis's go, the owner's numbered
   steps in `docs/ai/OWNER_TEST_PROPOSAL.md`.
2. ChatGPT:
   - switch `receiptPlan` to `previewLot` with `pricePaid` and `adjustedCost`;
   - set `propose_purchase` `maxItems` to 20, and run AT-04 as 5 × 20;
   - agree on §5a.
3. Claude builds §5a once agreed.

**Later, same evening:**
- Cowork's full browser suite passed on `80cd568`: 646 passed, 0 failed, 22 skipped. Both reviews
  pass. Cowork is asking Luis for a go for the **closed stage only**.
- Claude won't touch `claude/ask-owner-deploy` until Cowork relays Luis's exact words.
- ChatGPT is building `codex/ai-full` from `80cd568`, `8563bfe`, `ead75cc` and `ad3278e` for
  Claude's review.
- Two proposals, docs only and not built:
  - continuity between voice and text: `docs/ai/CONTRACT.md` §12, `claude/ai-core` @ `925ade6`;
  - the database guard: `docs/PRICE_PAID_GUARD.md`, `claude/price-paid` @ `7568d8f`.

**Then (5:39 PM CT): Luis's go for stage closed only.**
- Run [52190274806](https://github.com/Luis3377/StockPilot/actions/runs/52190274806)
  (`claude/ask-owner-deploy` @ `93303ca`, app `80cd568`, AI off) is waiting for his approval.
- Claude reviewed ChatGPT's `codex/ai-full` @ `93fd13f` (owner test plus the price-paid receipt
  review and the extract route): **approve** for the owner-only demo test, not the beta. Details in
  `QA_RESULTS.md`.
- Nothing past stage closed without his separate go.

**Decision for Luis (before price paid reaches the beta, not before):** the browser database guard
(`docs/PRICE_PAID_GUARD.md`).
- **Why it's needed.** An older build's next save of anything would rewrite every lot in that
  browser without its prices paid, as split by estimates.
- **Proposed.** Raise the database to version 3 on a browser's first price-paid save, in the same
  step as the save. Every beta build since RC1 already lets go of a version-3 database, or refuses
  it.
- **The cost.** It can't be undone in that browser, even by erasing. Browsers that never use price
  paid stay at version 2.
- **The alternative.** Version 3 for everyone in the build that ships price paid.

Claude recommends the first.

## AI gateway (phase A server) · 2026-12-27

Claude Code built the server half of phase A on `claude/ai-core` (@ `d46d8ef`, contract revision 3 in
`docs/ai/CONTRACT.md`), all behind mocks: no key, no paid call, no deploy. In `worker/src/gateway/`:
sign-in through Cloudflare Access, a ledger that reserves the worst case against each person's daily
and monthly allowance and the total budget before every call (capped at $100 a month in code), a
signature on every item the model makes, request checks, the OpenAI adapter with `store: false`, the
routes (status, consent, chat, owner pause/resume/usage) and logs with no content. Its own Worker
config ships with AI off and real records refused. A beta build now also refuses the AI assistant
build (`--mode askai`) and any `VITE_AI_*` setting. ChatGPT's `src/ai/assistant/tools.ts` is the one
tool source; ChatGPT's client needs one change (read `server_item` wrappers). Tests: Worker 211, app
844, real-build beta guard 12/12. A first chat message reserves about $0.0016 on `gpt-6-luna`
($0.016 on `gpt-6.1-terra`). Left for phase A: voice sessions on the shared ledger, and an owner
script for pause and usage. Deploying, a key, the caps, the model, the first users and real records
are Luis's decisions (listed under "Decisions needed").

Since then (@ `3baa70a`, contract revision 5): Cowork's GW-01 to GW-03 fixed (questions counted per
minute separately from tool rounds; the Stop button's upstream abort confirmed for Cloudflare with the
`enable_request_signal` flag; warmer, conversational instructions that keep the rules on figures,
saving and untrusted text) and **voice sessions on the shared ledger**: 60-second blocks reserved
before each starts, renewal, close and a server cutoff over OpenAI's side channel (from the owner
trial), the owner's pause ending every call, and voice switched off for everyone if a close can't be
confirmed. Voice ships off. Worker tests 240. Then (@ `b139293`): Luis's pause and usage script
(`scripts/ai-admin/admin.mjs`, his own Access sign-in through `cloudflared`, nothing secret in the
repository; app tests 857), a draft contract for photos, receipts, invoices, PDFs, CSV and XLSX
(`docs/ai/ATTACHMENTS.md`, nothing built), and a proposal for an owner-only test of the AI chat on
demo records (`docs/ai/OWNER_TEST_PROPOSAL.md`, not run). Next for Claude: review ChatGPT's
`codex/ai-integration` commit when Cowork sends it.

## iPhone keyboard fix · 2026-12-27

Luis's real-iPhone test of `e1e3dba` found SP-061 (S2): the keyboard panned the page and pushed the Ask
composer off the top. ChatGPT's fix `12e628e` on `codex/ask-stockpilot` (with SP-059 and SP-060) passed
Claude Code's and Cowork's reviews and is **live in the private beta** since 20:48 UTC (run 8, approved
by Luis; build `12e628e-my6b2vfh`; `QA_RESULTS.md`). Phone testers stay on hold until Luis retests on
his iPhone in Safari and the Home Screen app (`docs/beta/ASK_RETEST.md`). AI work continues on
`claude/ai-core` (gateway contract `docs/ai/CONTRACT.md`) and, for ChatGPT, `codex/ai-integration`.

## Ask StockPilot Phase A · 2026-12-27

`codex/ask-stockpilot` @ `e1e3dba` (ChatGPT; SP-055 to SP-058 fixed) passed Claude Code's review and
Cowork's tests, and is **live in the private beta** since 2026-12-27 (run 7, 05:44 UTC, approved by
Luis; build `e1e3dba-my5fa7h0`). Paid AI stays off. Open: SP-059 (deferred) and the proposed SP-060, a
test race in `polish.spec.ts:104` that predates Ask (10 of 40 phone runs fail on `f2c84b9` too; one-line
fix given). Still to check on a real iPhone: first microphone tap, VoiceOver, keyboard (SP-055).

## Voice follow-ups · 2026-12-27

PR #22 (`f2c84b9`, SP-047 and SP-049 to SP-052) passed Claude Code's review and Cowork's tests on the
same commit, and went live in the private beta on 2026-12-27 (run 6, approved by Luis); `e1e3dba` builds on it. Keep SP-048
open until the microphone and announcement behavior is tested on an iPhone with VoiceOver; SP-053 (S4)
is open for the same retest. Resolve and verify SP-047 through SP-049 on a real phone before inviting
outside testers.

## Review before beta deployment

For Codex branches, get Claude Code’s independent review and Cowork’s test pass on the
same candidate commit before asking Luis to approve deployment. Resolve findings and
have both reviewers check the revised commit. Only Luis can authorize the release.
Retest steps: [voice retest](docs/beta/VOICE_RETEST.md).

## Where things stand

- **Voice follow-ups are live in the private beta** (`https://stockpilot-beta.pages.dev`, behind
  Cloudflare Access): build **`f2c84b9-my54tkya`**, commit `f2c84b9a08ac40ab4c37766d46bae393d8d068bd`
  (`beta` = `codex/voice-followups`, PR #22 = `d4a1126` + SP-047, SP-049 to SP-052), deployed
  2026-12-27 00:54 UTC by run 52033949479 (run 6); new deployment `65f1cef3.stockpilot-beta.pages.dev`.
  Luis answered "yes" to putting `f2c84b9` on the private beta (6:49 PM Central, relayed by Cowork);
  `beta` was fast-forwarded from `d4a1126` (no force) and the run waited until **Luis3377 approved it in
  GitHub**. Before: Claude's review and release checks and Cowork's pass on the same commit. After:
  feedback link inserted, no form address in either log, every address `302`s signed out, production
  untouched (`QA_RESULTS.md`). Next: Cowork's signed-in retest on Luis's desktop.
- **Voice conversation was live in the private beta** (2026-12-26 22:23 UTC to 2026-12-27 00:54 UTC):
  build `d4a1126-my4zfjnw` (PR #21), run 52017081053 (run 5), deployment `a7350b1f`, approved by
  Luis3377 after his go relayed by Cowork.

- **Owner-only live voice trial (PR #23, `codex/owner-live-voice` @ `cca26b3`): done, voice OFF again.**
  Luis made it the priority (2026-12-27). `cca26b3` passed Claude's and Cowork's reviews. The separate
  Worker `stockpilot-owner-voice` is uploaded only from GitHub Actions
  (`.github/workflows/deploy-owner-voice.yml`, environment `owner-voice`; Luis approved every run):
  `closed` 52044367185, `origin` 52045651475, `live` 52046898654, `off` 52051222308. Luis made his one
  paid call on his iPhone (9:32 PM Central, Dec 26: "went very well"). Now: voice `false`, Access for Luis
  only, previews off; secrets, trial ID and trial store untouched (one call only: `owner-trial-1` is
  used). Scanner, beta and production unchanged throughout. Actual cost $0.09 (OpenAI, read by Cowork;
  may still lag). Luis plans one more test before Monday, possibly with new features: not approved yet,
  so he keeps the key and tokens for now. The workflow change for a new reviewed commit and trial ID is
  drafted on this branch for Cowork's review. No further paid call without Luis's approval. Plan: `docs/beta/OWNER_VOICE_TRIAL_PLAN.md`.
- **RC4 + voice entry was live in the private beta** (2026-12-26, 20:42 to 22:23 UTC) (`https://stockpilot-beta.pages.dev`, behind
  Cloudflare Access): build **`dc5925d-my4vwefl`**, commit `dc5925d04225b793c0428420c389e349456035ea`
  (`beta` = `codex/voice-entry-beta` = `claude/beta-rc-4` @ `4e327ff` + "Talk to StockPilot", built by
  ChatGPT), deployed 2026-12-26 20:42 UTC by run 52005618614 (run 4), approved by Luis3377; new
  deployment `a5f8bec8.stockpilot-beta.pages.dev`. The feedback link went in at deploy time ("Feedback
  link inserted"); neither log nor the artifact holds it. **Skipped before this deploy:** Claude's
  rerun of the release checks on the deployed commit and the RC4 guide's Part 0, so the update
  notice couldn't be checked on it.
- **Checked after the deploy.** Cowork, live: the build; saved figures identical to the baseline;
  signed out goes to the sign-in; Send feedback with the right link; the damaged-backup wording;
  SP-041 asks, keeps and discards, and an untouched form leaves; a typed voice purchase and sale in
  demo mode (profit up exactly 6.00). Claude, on `dc5925d`: unit tests 774 in three time zones,
  Worker 88, the full browser suite (505 passed, 0 failed, 0 flaky, 21 skipped), the deploy and build logs and the artifact (no form link, every address
  still `302`s signed out), and a review of the voice commit (`QA_RESULTS.md`): no money or date
  defect found; SP-042 (previews probably not read out by screen readers, S3) and SP-043 (small
  wording gaps, S4) filed for the voice branch.
- **Voice entry** ("Talk to StockPilot", beta only, English): turns a spoken or typed sentence into a
  purchase or sale draft that opens in the normal item or sale form, finds items, and answers
  questions with the rule-based engine. It never saves by itself, and refuses anything ambiguous.
  Still open: a real microphone and a real iPhone (`docs/beta/VOICE_RETEST.md`).
- **Voice conversation review** (`QA_RESULTS.md`): Claude approved `d4a1126` for the private beta and
  filed SP-047 to SP-050 (none changes a record). Replies are read by a voice on the device; the
  browser's speech recognition may use its own service. While ChatGPT's voice branches are open,
  Claude stays out of `src/pages/voice` and `src/domain/voice*`.
- **RC4** (`claude/beta-rc-4` @ `4e327ff`: the damaged-backup message, SP-041, a clean-browser restore
  test, the feedback link at deploy time) is part of what's live. Its release checks (on `630ac81`,
  same app code) are in `QA_RESULTS.md`; retest guide `docs/beta/COWORK_RC4_RETEST_HANDOFF.md`.
- **Release candidate 3 was live in the private beta** (2026-12-26, 19:15 to 20:42 UTC) (`https://stockpilot-beta.pages.dev`, behind
  Cloudflare Access): build **`020e760-my4qxexo`**, commit `020e760e7d777a2977c357b6e6ba8bb2bdde6739`
  (`claude/beta-rc-3`), deployed 2026-12-26 19:15 UTC after the owner's "go" and approval (run
  51988986908; new deployment `d0efa57c.stockpilot-beta.pages.dev`). It fixes Cowork's RC2 retest
  findings, SP-034 (a refused form gave no visible sign), SP-035 (switch labels wrapped on
  computers), SP-036 (last night's backup called "today"), its smaller notes and the same causes
  elsewhere (SP-037 to SP-040).
- **Checked by Claude** (`QA_RESULTS.md`, 2026-12-26): every release check on a clean checkout of the
  approved commit (unit 740, ×3 time zones; worker 88; browser 483/0/0; upgrade check from the Oct
  28 release and from RC2; version guard; beta build; paid-AI refusal); `beta` moved by
  fast-forward; the uploaded files are the checked artifact; signed out, every address `302`s to
  the sign-in; the deployed files show Beta, build `020e760-my4qxexo`, no AI; production unchanged.
- **Cowork's RC3 retest (2026-12-26): PASS.** Private, right build, figures identical, SP-034 to
  SP-039 fixed. One new finding, SP-041 (an unsaved Max Bid plan is lost without warning), which
  the project lead put in RC4. Not covered yet: a real iPhone, the update notice in an old tab,
  the Payouts switches with imported reports (on the RC4 testing checklist). No testers invited.
- **Cowork's RC2 retest (2026-12-25):** SP-018 to SP-033 confirmed fixed on the live beta; the
  baseline records unchanged.
- **Owner-only AI test prepared, not deployed** (`claude/ai-owner-test` = RC3 + the AI work):
  audit, costs, a separate Worker config with AI switched off, $10 safeguards. See
  `docs/AI_OWNER_TEST.md` on that branch.
- **Release candidate 2 was in the private beta until RC3 replaced it** (2026-12-26): build **`f5261ab-my3espgm`**, commit `f5261ab16a393763756829a4297cc1df7a830e8a`
  (`claude/beta-rc-2`), deployed 2026-12-25 20:24 UTC after the owner's "go" and approval (run
  51839463873; new deployment `fd8b5dcf.stockpilot-beta.pages.dev`). It fixes everything the first
  beta's QA found (SP-018 to SP-027, its smaller observations as SP-032) and what turned up looking
  for the same causes (SP-028 to SP-031, SP-033): `BUG_TRACKER.md`.
- **Checked by Claude** (`QA_RESULTS.md`, 2026-12-25): every release check on a clean checkout of the
  approved commit (unit 734/734, and in Chicago, LA, Tokyo; worker 88/88; browser suite 463/0/0;
  upgrade check; version guard 14/14; beta build; paid-AI refusal 10/10); records saved by the
  live `d91e75b`, including the defect-affected ones, open in RC2 unchanged; `beta` moved by
  fast-forward; the deploy waited for the owner's approval; the uploaded files are identical to a
  local build of the commit (apart from the build label); signed out, every address `302`s to the
  sign-in; the deployed files show Beta, build `f5261ab-my3espgm`, no AI. Database version 2, the
  backup format and stored records unchanged; nothing corrected silently.
- **Infrastructure: done 2026-12-24** by Claude Cowork and the owner
  (`docs/beta/COWORK_INFRA_HANDOFF.md`, findings folded into `docs/DEPLOYMENT.md`): production gate
  on `github-pages`; Zero Trust Free (team `stockpilot-beta`, One-time PIN); Pages project
  `stockpilot-beta` (production branch `main`); Access on the main and every preview address (two
  applications, one shared policy with only the owner's email); Pages-only API token (expires
  **2027-03-24**); GitHub `beta` environment with reviewer, `beta`-only branch rule and both secrets.
- **Branches on GitHub:** `beta` = `d4a1126` (what's deployed; a push to it deploys only after
  approval). `codex/voice-conversation` = `d4a1126` (PR #21); `codex/voice-followups` = PR #22 (not
  deployed); `codex/voice-entry-beta` = `dc5925d`. `claude/beta-rc-4` = RC4 (`4e327ff`).
  `claude/rc4-voice-docs` = these records, merged with `d4a1126` (start new work from `beta`).
  `claude/beta-rc-3` = RC3 (`020e760` + documentation-only commits).
  `claude/beta-rc-2` = RC2 (`f5261ab` + documentation-only commits).
  `claude/beta-rc-1` @ `4c938a7` (the first beta `d91e75b` + two docs commits). PR #17
  (`claude/beta-rc-2` → `claude/beta-rc-1`) and PR #16 are open, not merged.
- **Default branch** `claude/stockpilot-prototype` @ `281d57b` (Oct 28) is what's live on GitHub
  Pages. Untouched (one deployment, Oct 28).
- **The first beta** (`d91e75b-my2j3v2t`, deployed 2026-12-25 05:19 UTC) and its QA by Cowork:
  private, Beta, no AI, arithmetic exact; ten defects and twelve observations, all fixed in RC2.
- Not done, by the owner's limits: no merges, no production change, no paid AI, scanner Worker
  untouched, no testers invited, no forms published, no expenses. Production is still `281d57b`.

## Phase plan

| # | Phase | Status |
| --- | --- | --- |
| 1–9 | Docs, tutorial verification, audit, fixes, polish, data/perf/privacy, integration plan, beta prep, roadmap | Done (session log below) |
| 10 | Owner decisions of 2026-12-20: #16, deploy gate, beta tools, version guard, beta package | Done for everything Claude can do |
| 11 | Owner decisions of 2026-12-24: Cloudflare beta with the version guard, AI off, $0, production and scanner Worker untouched | Release candidate done; infrastructure done (Cowork + owner) |
| 12 | First beta deploy (owner's "go", 2026-12-25) | Done; tested by Cowork (SP-018 to SP-027 found) |
| 13 | Release candidate 2 (QA fixes) deployed (owner's "go", 2026-12-25) | **Done**: live as `f5261ab-my3espgm` until 2026-12-26; Cowork retest passed |
| 13 | Release candidate 2 (owner's brief, 2026-12-25): the QA's defects and polish, same root causes elsewhere, expanded tests | **Ready** on `claude/beta-rc-2`; deploy waits for the owner's "go" |
| 14 | RC2 retest (Cowork) → release candidate 3 (SP-034 to SP-040); AI audit, costs and the owner-only AI test (owner's brief, 2026-12-25) | **RC3 deployed 2026-12-26** (`020e760-my4qxexo`); `claude/ai-owner-test` ready, not deployed |
| 15 | RC3 retest (Cowork, PASS) → release candidate 4 (damaged-backup message, SP-041, clean-browser restore test, feedback link at deploy time); AI model comparison plan (not run) | **RC4 ready** on `claude/beta-rc-4`; deploy waits for the owner's "go" |

## Next step

0. **Ask StockPilot `e1e3dba` (live):** Cowork's signed-in retest on Luis's desktop, then the real-iPhone
   checks (microphone prompt, VoiceOver, keyboard). ChatGPT: SP-060 test fix when convenient.
1. **Cowork, on `f2c84b9`:** the signed-in retest on Luis's desktop (the update notice in the tab kept
   open on `d4a1126`, SP-051, SP-052); the rest of the RC4 retest; the voice checklist with a real
   microphone and a real iPhone (Luis), including SP-048 with VoiceOver on the speaker and SP-053.
2. **PR #23 (owner-only live voice, `02d9c94`):** approved by Claude for one owner-only trial. Needs the
   owner's go for that exact commit and his own setup (Access, OpenAI project, key, hard limit); nothing
   is set up, and no key or spending is authorized.
3. **Owner:** publish and open both feedback forms before inviting anyone (checklist B4a); the About
   wording for dictation (decision 10); then the rest of checklist part B and the "go" to invite
   testers.
4. **Owner, when ready:** the AI decisions in `docs/AI_OWNER_TEST.md` and `docs/AI_AUDIT.md` §4
   (branch `claude/ai-owner-test`); first, Cowork's read-only account check
   (`docs/beta/COWORK_AI_ACCOUNT_CHECK_HANDOFF.md` on that branch).

For later deploys: if a run stops at "Check the beta project", a secret value is probably wrong (or
the token expired, 2027-03-24); the owner re-enters it in the `beta` environment and re-runs the
job. Never print the values.

## Owner decisions (2026-12-24)

1. A separate, access-restricted **Cloudflare Pages** beta website.
2. **Include the version guard in the beta candidate.**
3. Keep all paid AI functionality disabled.
4. Keep production and the existing scanner Worker untouched.
5. A **$0** operating budget for this initial beta.

Authorized: the remaining local development and pre-deployment preparation. Not authorized:
pushing, merging, deploying, publishing, changing account settings, creating credentials,
spending money, contacting testers.

## Owner decisions (2026-12-20)

1. **Beta hosting:** a separate, access-restricted beta site on its own hostname (so its browser
   storage is separate). Production stays unchanged.
2. **Deploy gate:** approved. Claude prepares it; the owner applies the settings that need their
   own GitHub/Cloudflare login (see `docs/DEPLOYMENT.md`).
3. **PRs:** Claude may open PR #16 and prepare integration. **No merging of existing PRs and no
   deploys** until the owner explicitly authorizes them.
4. **Feedback:** a structured, private feedback form. Prepare questions, process and tester
   instructions; **don't publish it yet**.
5. **Version guard:** wanted before production. Develop and test it on an isolated branch with
   disposable test data only; no irreversible database change in any existing user environment.
6. **Improvements:** go ahead with copy diagnostics, new-version notice, justified performance
   work, error recovery, backup/restore verification, mobile/accessibility, first-run polish.
7. **Beta:** 5–10 testers, paid AI off. Prepare hosting recommendation, costs, deploy steps,
   tester onboarding and a release readiness checklist.

Standing rule: no expenses, nothing published, no tester contact, no production change without
the owner's explicit approval.

## Decisions needed from the owner

- **Price paid, database guard (before price paid or the receipt reader reaches the beta):** ship the
  guard as built on `claude/price-paid` @ `9784da9` (version 3 on a browser's first save of such
  records), or version 3 for everyone in that build. Both are irreversible per browser.
  `docs/PRICE_PAID_GUARD.md`.
- **AI gateway (before any deploy; Cowork is putting these to Luis):** where it's hosted on the same
  origin (Pages Functions recommended, `docs/ai/CONTRACT.md` §2), the dollar caps (test values $0.50 a
  day and $3 a month per person, $2 and $10 total), the model (`gpt-6-luna` or `gpt-6.1-terra`), the
  first people on the AI list, and whether real records may ever be sent. Then his separate go for the
  key, the deploy and switching AI on. For a first owner-only test, `docs/ai/OWNER_TEST_PROPOSAL.md`
  proposes its own Worker and Luis-only sign-in, $1 a day and $5 a month, an OpenAI hard limit of $5,
  and demo records only (expected under $0.25 for 100 questions).
- **Attachments (financial policy, `docs/ai/ATTACHMENTS.md` §10):** how a receipt with several priced
  lines becomes records. A lot splits cost by *estimated value*, so using printed prices there would
  mix paid and projected figures; Claude proposes a "by price paid" split. Also: tax and discounts in
  cost, real documents to OpenAI (and zero retention), and two browser libraries (pdf.js, an XLSX
  reader).

- **Owner voice, second test (planned by Luis, not approved):** the features he wants (he'll explain),
  then his explicit go for a second paid call with a new trial ID. Until then nothing is pushed to
  `claude/owner-voice-deploy`. The key and both 7-day Cloudflare tokens stay (his choice; the tokens
  expire 2027-01-03).

Actions only the owner can take (sign-in, payment details, credentials, approvals) are tagged in
`docs/beta/COWORK_INFRA_HANDOFF.md`. Decisions waiting for the owner:

1. **Publish and open the feedback forms before inviting testers** (checklist B4a). The forms exist
   (closed) and their link is stored as a secret; RC4 puts it behind Send feedback. Until the forms
   are published, the button shows Google's "not published" page.
2. **Decimal commas:** RC2 refuses `12,50` with a clear message instead of guessing. Accepting
   European formats for EUR/GBP users would be a later product change (ROADMAP 1.14).
3. **Future dates:** RC2 refuses dates after today for sales, purchases, bulk lots, logged time and
   trips (planning and Max Bid keep future dates). Should a trip or time entry ever be logged ahead?
4. **Defaults RC2 chose (confirm or change):** Year-End Review opens on the latest past year that
   has sales and no review, else this year; switching to Small business sets the low-stock default
   of 5 only when none is set; a collector without sales sees no "Sitting the longest" section;
   the standard build's Settings → About says "Early version" (the beta says "Private beta").
5. **Turn on two-factor sign-in for Cloudflare** (Cowork saw it off on 2026-12-24, still off on 2026-12-26). Recommended.
6. **Renew the Cloudflare token before 2027-03-24** (`docs/DEPLOYMENT.md`, section 3 step 4).
7. **The existing scanner Worker** is live with `SCANNER_ENABLED=true`, **but its only API key
   expired on 2026-12-10** (Cowork's read-only check, 2026-12-26). Any scan fails at Anthropic, so
   it can't spend money, yet its `/health` still says "ready" (that only checks a key is present).
   The beta never calls it. Recommended: switch it off (`SCANNER_ENABLED=false` in its Cloudflare
   settings) so it says what it is, and give it no new key. Only you can change it.
8. **Owner AI test key expiry: none yet.** When you create the owner test's key (in the
   "StockPilot Scanner Beta" workspace, about 90 days, `docs/AI_OWNER_TEST.md` on
   `claude/ai-owner-test`), write its expiry date here so it's renewed in time.
9. Later: authorization for the top-down merges and the production deploy
   (`docs/INTEGRATION_PLAN.md`, `docs/RELEASE_CHECKLIST.md` part D).
10. **Settings → About says "your records never leave this device"**, but with Talk to StockPilot's
   microphone, the browser or keyboard may send what's said (item names, prices) to its own speech
   service. The voice window and the tester guide say so; About doesn't. Proposed beta-only wording (Claude, 2026-12-26):
   "No AI model is used for insights, and StockPilot never sends your records anywhere. If you use
   the microphone in Talk to StockPilot, your browser or phone keyboard turns your speech into text
   and may send what you say, such as item names and prices, to its own speech service (for
   example Google's in Chrome or Apple's in Safari). Typing sends nothing." The production build keeps
   today's sentence (it has no voice). Not changed yet: waiting for the owner's OK and ChatGPT's voice branch.

**Important for any release:** never roll back the live site to the Oct 28 version once users
have the new one. The old code would delete the new kinds of records on its next save (with the
version guard, it can't open them at all).

## Blockers

_None._

## Session log

### Session (voice follow-ups live) — 2026-12-27
- Reviewed PR #22 at `f2c84b9` and ran every release check on a clean checkout: approve (SP-051 and
  SP-052 fixed; SP-053, S4, filed). Cowork passed the same commit (533 passed in the full suite).
- Re-reviewed PR #23 at `02d9c94`: all five earlier conditions met; approve for one owner-only trial.
- Owner's "yes" for `f2c84b9`, relayed by Cowork. `beta` fast-forwarded `d4a1126..f2c84b9` (no force).
  Run 52033949479 (run 6): build passed; Luis3377 approved the deploy himself. Post-deploy: "Feedback
  link inserted", no form address in the logs, every address `302`s signed out, production still
  `281d57b`.

### Session (voice conversation live) — 2026-12-26
- Owner's go for `d4a1126`, private beta only, relayed by Cowork. Release checks on a clean checkout
  (upgrade from the Oct 28 release and from `dc5925d`, version guard, paid-AI refusal, feedback-link
  step, layout specs with CI fonts): all passed. `beta` fast-forwarded `dc5925d..d4a1126` (no force).
- Run 52017081053 (run 5): build passed; the deploy job waited until Luis3377 approved it in GitHub.
  Post-deploy: "Feedback link inserted", no form address in logs or artifact, every address `302`s
  signed out, production still `281d57b`.
- Merged `beta` into these records and reconciled `BUG_TRACKER.md` (SP-042 to SP-045 live; SP-046 is
  the Worker test; SP-047 to SP-050 for PR #22).
- Started the read-only review of PR #22 (`4bdb23e`).

### Session (RC4 + voice live) — 2026-12-26
- RC4 went live together with ChatGPT's voice entry (`dc5925d`, run 52005618614, approved by the
  owner) before Claude's rerun on the deployed commit and before the RC4 guide's Part 0.
- Afterwards, on a clean checkout of `dc5925d`: every unit and Worker test, the full browser suite,
  the production build (no voice code), the microphone lifecycle, the run's logs and artifact (no
  form link), signed-out answers. Read-only review of the voice commit: SP-042 and SP-043 filed for the
  voice branch, no fix by Claude (ChatGPT is working in those files).
- Records brought up to date on `claude/rc4-voice-docs` (from `dc5925d`). `beta` merged into
  `claude/ai-owner-test` (only `CHANGELOG.md` conflicted). Proposed About wording for dictation
  (decision 10).

### Session 1 (RC2 deploy) — 2026-12-25
- Cowork's Part 0 baseline (read on `d91e75b`, made-up records) and the owner's "go" for
  `f5261ab16a393763756829a4297cc1df7a830e8a`, private beta only.
- Reran every release check on a clean checkout of that commit: all passed. Added a scratch check
  that records saved by `d91e75b`, including the defect-affected ones, open in RC2 unchanged.
- `beta` fast-forwarded to `f5261ab` (no force); the deploy waited for the owner (reviewer
  Luis3377); the artifact matched a local build; the owner approved; deployed at 20:24 UTC
  (`f5261ab-my3espgm`, 51 files). Signed-out checks, the deployed files in a browser, production
  unchanged: all as expected (`QA_RESULTS.md`).
- Retest handoff updated for Parts 1–7: the baseline figures, demo mode for every step that saves,
  the build to expect, and a corrected step (the beta says "Private beta", not "Early version").

### Session 1 (release candidate 2) — 2026-12-25
- The owner's brief: fix everything the first beta's QA found, prioritizing money, data integrity
  and dates; the polish list; tests written to fail first; look for the same causes elsewhere;
  prepare RC2 and a Cowork retest. No deploys, merges, Cloudflare changes, paid AI or testers.
- Phase 1: SP-018 (money), SP-019/020 (local dates), SP-021 (future dates), SP-022 (manifest),
  SP-023 (discard question), SP-024 (narrow phones), SP-025, SP-026, SP-027, and notifications
  moved off dialog buttons. Phase 2: the twelve smaller observations (SP-032).
- Phase 4 finds: SP-028 (typed quantities and counts changed silently), SP-029 (two phone pages
  scrolled sideways, hidden by a blind width check), SP-030 (lesson box lag and two load-sensitive
  tests, already failing on RC1), SP-031 (collector Insights wording).
- Full regression on `df3f863`: everything passed (`QA_RESULTS.md`). Docs, `docs/beta/COWORK_RC2_RETEST_HANDOFF.md`.
- GitHub CI was red on mobile from `106bd7e` while every local run passed: its font (DejaVu Sans)
  is wider. Reproduced with `scripts/ci-fonts/fonts.conf`; looking further found labels running out
  of their buttons with any font (SP-033, fixed in `0c1de32`). One guided-tour flake on CI traced
  to the `settledBox` helper (SP-030 follow-up, `ea8ba8e`). Every check rerun on the final code:
  all passed; GitHub CI 4/4. PR opened.
- Known limitations kept: unit-test fixtures use noon UTC, so the whole suite is valid from UTC−11
  to UTC+11 (the dedicated time-zone tests cover +13 and +14); the Sales page shows the inventory
  losses card only once a sale exists (no period picker there before that).

### Session 1 (first beta deploy) — 2026-12-25
- Cowork finished the infrastructure on 2026-12-24 (its report is in `QA_RESULTS.md`). The owner
  gave the "go" for `d91e75b`.
- Reran every check on that exact commit: all passed (399/0/0 browser suite). Confirmed the
  Cloudflare API field names behind the workflow's pre-upload check, the signed-out redirects, and
  that no `beta` branch existed. Pushed `beta` at `d91e75b`; the build job passed and the deploy
  waits on the `beta` environment (reviewer Luis3377; confirmed read-only from the run's pending
  deployment).
- Folded Cowork's findings into the docs (Restrict previews; production branch shown; one shared
  Access policy; team and sign-in page names; charges above free limits; token expiry) and wrote
  `docs/beta/COWORK_POSTDEPLOY_TEST_HANDOFF.md`. Docs commit kept local until the owner OKs a push.
- The owner approved the run; it deployed `d91e75b` (51 files; pre-upload check passed). Signed-out
  checks on every address passed; the deployed artifact was downloaded and its exact files driven
  in a browser (desktop + iPhone): Beta, build `d91e75b`, no AI, no errors.

### Session 1 (Dec 24 handoff) — 2026-12-24
- Started from Cowork's read-only infrastructure handoff; rechecked only the Git facts it states
  (all matched: production `281d57b` → #15 `a9bade8` → working branch `9140858`; the guard lacked
  only `9140858`; no `beta` branch).
- SP-016 found and fixed: a beta-mode build with `VITE_CHANNEL` overridden could turn on paid AI.
  New guard module, unit tests and `scripts/beta-ai-guard-check/run.sh` (also in CI) (`b0a5b31`).
- The seven doc corrections, verified against Cloudflare's current docs (and the one-time PIN no
  longer being added automatically); Cowork infrastructure handoff and placeholder page (`6b8905c`).
- Version guard merged with the above; release candidate `claude/beta-rc-1` @ `6d1e91b`, fully
  tested (399/0/0 browser suite). Found that Direct Upload projects don't show their production
  branch, so the deploy workflow now checks it before uploading (`3119ff3`). Candidate `8c3925b`.
- On the owner's OK, pushed `claude/beta-rc-prep` and `claude/beta-rc-1` (CI only). The tag push
  was refused by the session's Git proxy (policy); not worked around.
- CI: `8c3925b` green; `claude/beta-rc-prep` failed the demo-mode accessibility sweep on iPhone 13
  (SP-017): the test checked the dark Overview while its buttons were still fading after the theme
  switch. Reproduced, fixed in the test (`f807c2c`), 20/20 stress runs, merged into the candidate.


### Session 1 (after the owner's decisions) — 2026-12-20/21
- CI split into per-device browser jobs (the single job was near its time limit) (`67618f6`).
- PR #16 opened.
- New: "a new version is available" notice and a two-versions-in-two-tabs warning; Copy
  diagnostics (no record contents); backups read back before they count; restores confirmed;
  "Check a backup file"; emergency backup on the crash screen; private beta build with a Beta
  label, feedback link and the AI scanner refused at build time (`13de892`).
- Save-error bar with "Save again" and "Download a backup"; 320 px phone sweep; WCAG 2.2 AA added
  to axe checks; beta note in onboarding; phone load-time script (`07810e8`).
- Full suite #5 found SP-015 (the new backup check rejected form-added items); fixed with a
  regression test (`e3f8c0e`).
- Beta package: deploy workflow, `docs/DEPLOYMENT.md` (hosting, $0 costs, setup, gate),
  feedback form spec + Apps Script (creates the forms closed), tester guide, invitation,
  `docs/RELEASE_CHECKLIST.md` (`4475fe8`).
- Version guard built on `claude/version-guard` with unit, browser and two-release checks, all
  on disposable data (`926da14`).


### Session 1 (later) — 2026-12-20
- Phase 5: the demo now shows the signature features: a lot, a Max Bid plan, sourcing, a trip,
  time, a tax reserve (SP-009, `b3bc974`).
- Phases 6–9: `docs/INTEGRATION_PLAN.md`, `docs/BETA_PLAN.md`, `docs/BETA_TESTER_GUIDE.md`,
  `ROADMAP.md` rewritten, and `scripts/upgrade-check/` (live data opens unchanged here: passed)
  (`e1863e8`).
- Phase 4: SP-002 (guided tour flaky on phones) root-caused and fixed, 80/80 stress runs
  (`f09e5a8`). Full suite #3: 372 passed, 0 flaky.
- Phase 6: dev-dependency advisories patched (SP-004; `npm audit` 0) and screens split into
  their own files (SP-005; first load 1.3 MB → 868 kB, 369 → 262 kB gzip), with a "couldn't be
  loaded" screen. Vite 8.4's new process lock needed `--bypass-lock` on the test servers.

### Session 1 (continued) — 2026-12-20
- Phase 2: new `e2e/verify-lessons.spec.ts` walks all 17 lessons in every mode with independent
  expected figures and practice-isolation checks. 18/18 pass after fixing SP-006 and SP-007.
- Phase 3: new `e2e/audit-sweep.spec.ts` + `e2e/fixtures/sampleBusiness.ts` (realistic data built
  with domain actions) sweep every screen in every mode, empty, missing records and dark mode.
  Fixed SP-003, SP-010 and SP-014. Hand-checked the figures on the main money screens.
- Full e2e on the Phase 2/3 changes: 351 passed, 1 flaky → root-caused as SP-013 (forms reset
  after paint) and fixed. Added error boundaries (SP-008) and the phone photo placeholder (SP-011).
- Commits: `0ae8327`, `2e72368`, `008f0ad`, `d0301f0`.

### Session 1 — 2026-12-20
- Verified repo access, fetched all branches, confirmed baseline `a9bade8`.
- Created working branch, installed dependencies, ran baseline checks.
- Found from CI history: two intermittent mobile tutorial tests (see `BUG_TRACKER.md`).
- Found: dev-dependency advisories (Vite, wrangler), bundle size 1.3 MB (369 kB gzip) vs.
  README's "~155 kB".
