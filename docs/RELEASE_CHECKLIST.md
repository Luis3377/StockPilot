# Release readiness checklist

_For the owner and Claude. Work through it top to bottom: each part has to be complete before the
next one starts. **Owner** items need your login, payment details, a credential or your decision;
**Claude** items are done in a session and recorded in `QA_RESULTS.md`; **Cowork** items are browser
steps in `docs/beta/COWORK_INFRA_HANDOFF.md`, done with your OK. Status as of 2026-12-25._

## A. Before you test the beta yourself

**Release candidate (Claude)**

| # | Item | Who | Status |
| --- | --- | --- | --- |
| A1 | Release candidate `claude/beta-rc-1` = working branch + doc corrections + SP-016 fix + version guard (decision 2026-12-24) | Claude | Done: `6d1e91b` (tested), `3119ff3` (+ deploy workflow's pre-upload check), `8c3925b` (records; GitHub CI green), then the SP-017 test fix. Candidate = branch tip, app code identical to `6d1e91b`. Pushed 2026-12-24 |
| A2 | `npm run check` (typecheck, unit tests, build) on the candidate | Claude | Done: 467/467 on `6d1e91b`, again on `3119ff3` |
| A3 | `npm run test:worker` (the AI backend's own tests; nothing is called) | Claude | Done: 88/88 on `6d1e91b` |
| A4 | Full browser suite (`npm run test:e2e`), desktop and iPhone 13 | Claude | Done: 399 passed, 0 failed, 0 flaky on `6d1e91b` |
| A5 | Upgrade check: data saved by the live version opens unchanged (`scripts/upgrade-check/run.sh`) | Claude | Done: no differences on `6d1e91b` |
| A6 | Version-guard check against the real Oct 2026 build (`scripts/version-guard-check/run.sh`) | Claude | Done: 14/14 on `6d1e91b` |
| A7 | `npm run build:beta` succeeds, and every beta build refuses paid AI (`scripts/beta-ai-guard-check/run.sh`, SP-016) | Claude | Done: build OK; 10/10 refusals on `6d1e91b` and `3119ff3` |

**Infrastructure, protected before anything real is uploaded** (`docs/DEPLOYMENT.md`, sections 1 and 3)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| A8 | Production gate: required reviewer on `github-pages` (branch restriction already in place) | Owner approves; Cowork can click | Done 2026-12-24: reviewer Luis3377, admin bypass off, branch list unchanged |
| A9 | Zero Trust Free set up (payment details required, $0), neutral team name, **One-time PIN** added | Owner | Done 2026-12-24: Free plan, team `stockpilot-beta`, One-time PIN, no charge |
| A10 | Pages project `stockpilot-beta` created with the **placeholder page** only; address exactly `stockpilot-beta.pages.dev`; production branch `main` (Settings → General; the deploy workflow checks it too) | Cowork, with your OK | Done 2026-12-24: Direct Upload, production branch `main`, placeholder byte-identical |
| A11 | **Check the gate on the placeholder, before the first real deploy:** Access applications for the main address and `*.stockpilot-beta.pages.dev`, only your email allowed; in a private window, the main address **and** a preview address show the Cloudflare sign-in; your code then shows the placeholder | Cowork + Owner (receives the code) | Done 2026-12-24: 2 applications, one shared policy (your email only); signed out, main, preview, a made-up address, `/index.html`, `main.` and `/version.json` all showed the sign-in; after sign-in, the placeholder. Rechecked by Claude 2026-12-25 (`302` to the sign-in) |
| A12 | API token limited to Cloudflare Pages: Edit, your account only | Owner (credential) | Done 2026-12-24: expires **2027-03-24** |
| A13 | GitHub `beta` environment: you as required reviewer, `beta` branch only, both Cloudflare secrets. Exists **before** any `beta` branch is pushed | Cowork creates; Owner pastes secrets | Done 2026-12-24: reviewer Luis3377, admin bypass off, branch `beta` only, both secret names; no repository secrets |

**First deploy**

| # | Item | Who | Status |
| --- | --- | --- | --- |
| A14 | Your **"go"**. Claude reruns the checks on the approved commit, confirms (with you or Cowork, in the browser) the environment, reviewer and secret names, then creates and pushes `beta`; you approve the run in GitHub Actions | Owner → Claude | Done 2026-12-25: "go" for `d91e75b`; every check rerun and passed; `beta` pushed at `d91e75b`; you approved run 51729293899; deployed (51 files, pre-upload check passed) |
| A15 | After the deploy: in a private window the main and a preview address still show the sign-in; after signing in, the main address shows StockPilot (not the placeholder) with the **Beta** badge and no AI scanner | Owner | Done 2026-12-25: signed out by Claude (`302` everywhere); signed in by Cowork (build `d91e75b-my2j3v2t`, Beta, no AI; check 3.8 failed and ten defects reported, SP-018 to SP-027) |

**Release candidate 2** (fixes from the first QA pass; `BUG_TRACKER.md` SP-018 to SP-032)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R1 | `claude/beta-rc-2` = `claude/beta-rc-1` @ `4c938a7` + the fixes, each with a test that failed first | Claude | Done: app code final at `0c1de32` (later commits: a test helper and Markdown); pushed; GitHub CI green; PR opened |
| R2 | `npm run check`, `npm run test:tz` (Chicago, Los Angeles, Tokyo), `npm run test:worker` | Claude | Done: 734/734 (×3 zones), worker 88/88 |
| R3 | Full browser suite, desktop + iPhone 13 (includes the beta build at 320–430 px in all modes, install behind a stand-in for Access) | Claude | Done: 463 passed, 0 failed, 0 flaky |
| R4 | Upgrade check, version-guard check, `build:beta`, paid-AI refusal | Claude | Done: no differences; 14/14; OK; 10/10 |
| R5 | Part 0 of `docs/beta/COWORK_RC2_RETEST_HANDOFF.md`: note the first beta's figures **before** the deploy | Cowork + Owner | Done 2026-12-25 (Cowork; baseline copied into the handoff) |
| R6 | Your **"go" for the named RC2 commit**; Claude reruns the checks on it and moves `beta`; you approve the run | Owner → Claude | Done 2026-12-25: "go" for `f5261ab`; checks passed; `beta` fast-forwarded; approved; live as `f5261ab-my3espgm` |
| R7 | The RC2 retest (old records unchanged, every defect, narrow screens, production unchanged) | Cowork + Owner | Done 2026-12-25 (Cowork): SP-018 to SP-033 confirmed fixed; found SP-034 (S3), SP-035 (S3), SP-036 (S4) and four smaller notes |

**Release candidate 3** (fixes from the RC2 retest; `BUG_TRACKER.md` SP-034 to SP-040)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R8 | `claude/beta-rc-3` = `claude/beta-rc-2` @ `52a9558` + the fixes, each with a test that failed first | Claude | Done: pushed; PR opened (see `PROJECT_STATUS.md`) |
| R9 | `npm run check`, `npm run test:tz`, `npm run test:worker`, full browser suite, layout specs with CI's fonts, upgrade check, version guard, `build:beta`, paid-AI refusal | Claude | Done: `QA_RESULTS.md` 2026-12-25 (RC3) |
| R10 | Your **"go" for a named RC3 commit** before anything is deployed; then the same deploy steps as R6 | Owner → Claude | Done 2026-12-26: `020e760`, build `020e760-my4qxexo`, run 51988986908 approved by Luis; checks in `QA_RESULTS.md` |
| R11 | Retest of the RC3 fixes on the live beta (SP-034 to SP-039; the RC2 checks still apply) | Cowork + Owner | Done 2026-12-26: PASS; one new finding, SP-041 (`QA_RESULTS.md`) |

**Release candidate 4** (`claude/beta-rc-4`: a plain message for a damaged backup, a restore test in a
clean browser with lots, payouts and closed months, SP-041, the feedback link kept out of public
logs; the feedback form's link goes in only at deploy time)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R12 | `claude/beta-rc-4` = `claude/beta-rc-3` + the changes, each with a test that failed first where it fixes something | Claude | Done: pushed |
| R13 | `npm run check`, `npm run test:tz`, `npm run test:worker`, full browser suite, layout specs with CI's fonts, upgrade check (from the Oct 28 release and from RC3), version guard, `build:beta`, paid-AI refusal | Claude | Done 2026-12-26, all passed (`QA_RESULTS.md`, RC4 entry). The rerun before the deploy was skipped; run afterwards on the deployed `dc5925d` (`QA_RESULTS.md`, "RC4 + voice entry live") |
| R14 | The feedback link: the secret `BETA_FEEDBACK_URL` set on the `beta` environment (B4); then your **"go" for a named RC4 commit**, and the deploy steps as R6. The deploy job's log should say "Feedback link inserted" | Owner → Claude | Done 2026-12-26: deployed together with voice entry as `dc5925d` (build `dc5925d-my4vwefl`, run 52005618614, approved by the owner); the log says "Feedback link inserted" |
| R15 | Retest of RC4 on the live beta (`docs/beta/COWORK_RC4_RETEST_HANDOFF.md`; keep a tab open on RC3 before the deploy). Also covers what earlier retests couldn't: **a real iPhone** (Safari and the Home Screen app, `docs/MANUAL_TESTS_IOS.md`); **the update notice** in a tab left open on the older version (open the beta before the deploy, keep the tab, check it says "A new version is available" after); **the Payouts switches** (Sales & Profit → Payouts) with eBay reports imported (demo mode has none: import the sample reports in a practice or test setup, never real data) | Cowork + Owner | Partly done: Cowork checked the build, figures, sign-in, feedback link, the damaged-backup message and SP-041 on the live beta. The update notice can't be checked on this deploy (no tab was kept open on RC3): do it before the next one. Voice: `docs/beta/VOICE_RETEST.md` |

**Voice conversation** (`codex/voice-conversation`, PR #21, `d4a1126` = `dc5925d` + spoken
back-and-forth, corrections, percentage fees and what-ifs)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R16 | Claude's independent review and Cowork's test pass on the same commit; findings filed | Claude, Cowork | Done 2026-12-26: approved; SP-047 to SP-050 filed for PR #22 (`QA_RESULTS.md`) |
| R17 | Full browser suite and unit runs on the commit; upgrade check (Oct 28 release and `dc5925d`), version guard, paid-AI refusal, feedback-link step, layout specs with CI's fonts | Claude | Done 2026-12-26, all passed |
| R18 | Your **"go" for the named commit**; `beta` fast-forwarded, the build passes, the run waits for your approval in GitHub | Owner → Claude | Done 2026-12-26: go relayed by Cowork; run 52017081053 (run 5) approved by the owner; build `d4a1126-my4zfjnw`, deployment `a7350b1f`; log says "Feedback link inserted"; every address `302`s signed out |
| R19 | Retest on the live beta: the update notice (tab kept open on `dc5925d`), baseline figures, the voice retest (`docs/beta/VOICE_RETEST.md`) with a real microphone and iPhone, SP-048 with a real screen reader | Cowork, Owner | Open |

**Voice follow-ups** (`codex/voice-followups`, PR #22, `f2c84b9` = `d4a1126` + SP-047, SP-049 to SP-052)

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R20 | Claude's independent review and Cowork's test pass on the same commit; findings filed | Claude, Cowork | Done 2026-12-27: both passed `f2c84b9`; SP-053 (S4) filed (`QA_RESULTS.md`) |
| R21 | Full browser suite and unit runs on the commit; upgrade check (Oct 28 release and `d4a1126`), version guard, paid-AI refusal, feedback-link step, layout specs with CI's fonts | Claude | Done 2026-12-27, all passed |
| R22 | Your **"go" for the named commit**; `beta` fast-forwarded, the build passes, the run waits for your approval in GitHub | Owner → Claude | Done 2026-12-27: go relayed by Cowork; run 52033949479 (run 6) approved by the owner; build `f2c84b9-my54tkya`, deployment `65f1cef3`; log says "Feedback link inserted"; every address `302`s signed out |
| R23 | Retest on the live beta: the update notice (tab kept open on `d4a1126`), SP-051 and SP-052 signed in, the voice retest on a real iPhone, SP-048 with VoiceOver, SP-053 | Cowork, Owner | Open |

## B. Go / no-go before inviting testers

| # | Item | Who | Status |
| --- | --- | --- | --- |
| B1 | You've used the beta for real (`docs/BETA_TESTER_GUIDE.md`, "What we'd like you to try"), including backup → Restore from backup | Owner | Open |
| B2 | Manual pass on a real iPhone, Safari and Home Screen app (`docs/MANUAL_TESTS_IOS.md`) | Owner | Open |
| B3 | Feedback form created with the script and reviewed; its tester link stored as the secret `BETA_FEEDBACK_URL` on the `beta` environment, never in a file or commit (`docs/beta/FEEDBACK_FORM.md`) | Owner (or Cowork, with your OK) | Done 2026-12-26: forms created, closed and unpublished; secret set on `beta` by Cowork with your OK |
| B4 | A beta deploy after B3 (your go for a named commit): its deploy log says "Feedback link inserted" | Owner → Claude | Open |
| B4a | **Publish and open both forms** (each form → Publish; Responses → Accepting responses on). Then, signed in to the live beta: **Settings → Feedback & problems → Send feedback** opens the form, ready for answers (not Google's "not published" page), and the welcome note points to Settings. Do this before inviting anyone | Owner (or Cowork) | Open |
| B5 | Placeholders filled in the tester guide and invitation (`docs/beta/INVITE_EMAIL.md`): beta address, your reply email | Owner | Open |
| B6 | No open S1 or S2 in `BUG_TRACKER.md`, **in the deployed build** | Claude | Open until RC2 is deployed: SP-018 (S1), SP-019 and SP-028 (S2) are fixed in RC2 but still in the live beta |
| B7 | Testers' emails added **once** to the reusable Access policy "Cloudflare Pages Preview URLs" (Zero Trust → Access controls → Policies), which both applications (main address and previews) use; nothing broader; stay under the 50-user free limit | Owner (or Cowork, with the list you give it) | Open |
| B8 | **Your "go" to invite.** You send the invitations yourself; Claude never contacts testers | Owner | Open |

## C. During the beta

- Read form responses daily in week 1; paste new ones into a session for triage
  (`docs/beta/FEEDBACK_FORM.md`, "Reporting process").
- Any S1 (wrong money, data loss, crash on a main path): stop inviting until it's fixed.
- Fixes go through a PR with CI → merge into the beta branch → deploy after your approval.
- Never roll the beta back to an older build without checking `docs/VERSION_GUARD.md`: an older
  build may not read records saved by a newer one.

## D. Before the production release

| # | Item | Who | Status |
| --- | --- | --- | --- |
| D1 | **Production deploy gate on** (required reviewer on `github-pages`; `DEPLOYMENT.md` section 1) | Owner | Open: do this first, before any merge into the default branch |
| D2 | Beta wrap-up done; every S1/S2 found in the beta fixed and retested | Claude | — |
| D3 | Version guard in the release (`docs/VERSION_GUARD.md`) | Owner decision → Claude | Decided 2026-12-24: it ships in the beta candidate, so production gets what testers used |
| D4 | PRs #1–#16, plus the beta-candidate branches, merged in order (`docs/INTEGRATION_PLAN.md`); CI green on the final branch | Owner authorizes → Claude | Not started: needs your authorization |
| D5 | Full browser suite, upgrade check and version-guard check on the exact commit to release | Claude | — |
| D6 | `CHANGELOG.md` has the release notes; `README.md` matches what ships | Claude | — |
| D7 | Merge into the default branch, then **approve the deploy** in GitHub Actions | Owner | — |
| D8 | After the deploy: open the live site in a normal window and in an existing tab with old data; both show your records; a backup downloads and checks | Owner + Claude | — |
| D9 | Rollback plan ready: redeploy the previous good commit through the same gate. Don't roll back past the version guard once it's live (`docs/VERSION_GUARD.md`) | Claude | Documented |

## What stays off

- **Paid AI in the beta.** Every beta build refuses an AI address (SP-016), so the beta has no
  scanner and no "explain with AI", and calls no AI service.
- **But note:** the existing scanner Worker (`stockpilot-scanner`) is still deployed and
  **enabled**, with its AI key and its own monthly budget limit. It predates the beta, the beta
  never calls it, and it's left untouched by your decision (2026-12-24). Switching it off is a
  separate decision, listed in `PROJECT_STATUS.md`. Never run `npm run deploy:preview` in
  `worker/`: it overwrites that Worker.
- Any automatic copying of data between the live site and the beta: moving data is always backup
  → Restore from backup, done by the person who owns the data.
