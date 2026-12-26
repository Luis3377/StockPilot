# Choosing the scanner's model: comparison plan (Haiku 5.5, Sonnet 5.6, Opus 5.6)

_Written 2026-12-26 by Claude Code. **Status: plan and tooling ready, not run.** Running it calls
the real Anthropic API and costs money, so it needs Luis's approval first. Proposed ceiling:
**$3.20**, pending Luis. No photos, expected answers, results, keys or account details go in this
repository: it's public._

The rules below are the project lead's (ChatGPT, relayed by Cowork, 2026-12-26). Claude Code's
review is in "Clarifications"; nothing in it loosens a rule.

## The rules

- The **same 30 photos** for all three models: **20 clear or moderate**, **10 difficult**.
- **Expected answers are written first**, before any model runs.
- Answers are **shuffled and anonymized before grading**: the grader doesn't know which model gave
  which answer.
- A model **meets the bar** when, on those photos, it has:
  - at least **18 of the 20** clear or moderate photos **right**;
  - at least **8 of the 10** difficult photos **handled appropriately**;
  - **zero** invented brands, models, editions, sizes or conditions;
  - at least **29 of 30** technical successes.
- A median time **under 6 seconds** is preferred (not required).
- An **honest "not sure"** ranks above a confident wrong answer. **Correctly declining** an
  ambiguous multi-item lot photo counts as success.
- **The cheapest model that meets the bar wins.** 30 photos is preliminary evidence, not proof.

## Clarifications (Claude Code's review)

I agree with the rules. These make them checkable the same way by anyone:

1. **"Invented" means stated without evidence in the photo, even if it happens to be right.** A
   size, edition or model number the photo doesn't show, stated as fact, is invented. Saying it
   can't be seen ("check the tag for the size") is honest, not invented. The grader judges from the
   photo, not from what they know about the item. One invented detail disqualifies the model.
2. **A technical success is a usable answer on the first try.** An API error, a timeout, or an
   answer that fails the scanner's validation is a failure, and it is never "right" or "handled".
   No retries: the app wouldn't retry either. "I don't recognize this" is an answer, not a failure.
3. **On clear and moderate photos only "right" counts.** An honest "not sure" there isn't right,
   but the result table shows it beside the wrong answers, so the ranking above stays visible. On
   difficult photos, "right" and an honest "not sure" or correct refusal both count as handled.
4. **The photo set and the expected answers are fixed before the run.** No photo is dropped or
   answer edited afterwards. The script copies the expected answers into the results folder and
   records their fingerprint (SHA-256) before the first API call.
5. **Luis writes the expected answers.** He knows what each item really is; a photo alone may not.
   For a difficult photo, the expected answer can be the right behaviour ("several different items:
   should decline or say it can't tell").
6. **Time is measured from the computer running the script straight to Anthropic.** The real app
   adds the phone's upload and the Worker, roughly half a second to a second and a half. That's why
   it stays a preference.
7. **What blinding can't hide:** answer style (length, wording) can hint at the model. Grade each
   answer against the expected answer, not its style. Whoever runs the script can still grade: in
   blind mode it prints no answers or model names, and keeps everything that names a model in a
   `sealed/` folder until the marks are in.
8. **If no model meets the bar, choose none from this run.** Look at why first (wrong photos, the
   prompt, effort). A second run is a new spend and needs Luis's approval again.
9. **Settings are the scanner's own:** the same prompt, schema, validation and **low** effort as the
   app (`worker/src/config.ts`). The 5.6 models can't turn thinking off; low effort is what the app
   would use.

## Cost and safety

- **Worst case: $3.18** for 30 photos × 3 models (the most the scanner lets one scan cost: Haiku
  $0.0017, Sonnet $0.035, Opus $0.070). This is a hard limit: each call is capped, and the script
  refuses to start if the worst case is above `--max-usd`. Run it with `--max-usd 3.20`.
- **Typical: about $1.15** (per photo about $0.0006 + $0.012 + $0.025; `docs/AI_COSTS.md`).
- **One run.** Use the owner test's key in the **"StockPilot Scanner Beta"** workspace, whose $10
  monthly limit stops any surprise. The run counts toward that month's $10, so do it before owner
  testing starts that month, or allow for it.
- **Photos go to Anthropic.** No people, faces, addresses, documents, receipts or anything
  personal. Keep the photos, `expected.csv` and the results folder **outside the repository**
  (e.g. `~/scanner-photos`); `compare-results*` is git-ignored as a backstop.
- The key is typed into the terminal for the run only (`read -s`), never saved, pasted into a chat
  or put in a file. No test in the repository calls the real API.

## Steps

On Luis's computer (or by someone he approves, on his computer). Steps 3, 5 and 6 are free.

1. **30 photos** in one folder, resized to at most 1,600 px on the long side and converted from HEIC
   to JPEG, as the app does (macOS: `sips -s format jpeg -Z 1600 *.HEIC --out resized/`). 20 clear or
   moderate across shoes, electronics, clothing, collectibles, tools and household items; 10
   difficult: blurry, glare, a partly hidden label, an unbranded item, a label in another language,
   an item still in packaging, and at least two mixed multi-item lots.
2. **`expected.csv`**, written now, one line per photo: `file,difficulty,expected answer`, where
   difficulty is `clear`, `moderate` or `difficult`. Quotes around answers with commas:
   ```text
   file,difficulty,expected
   IMG_0412.jpg,clear,"Nike Air Jordan 1 Mid, white and red; size not visible"
   IMG_0430.jpg,difficult,"Mixed lot (tools and cables): should decline or say several items"
   ```
3. **Dry run** (free): checks there's exactly one expected answer per photo and prints the worst
   case:
   ```bash
   cd worker
   npx tsx scripts/compare-models.ts --photos ~/scanner-photos/resized --expected ~/scanner-photos/expected.csv --max-usd 3.20
   ```
4. **The paid run, only after Luis's approval:**
   ```bash
   read -s ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
   npx tsx scripts/compare-models.ts --photos ~/scanner-photos/resized --expected ~/scanner-photos/expected.csv --max-usd 3.20 --confirm-cost
   unset ANTHROPIC_API_KEY
   ```
   It prints only progress and the running spend.
5. **Blind grading** (free): open `compare-results-…/grading.html` in a browser. For each photo it
   shows the expected answer and the answers as A, B and C, in a different order on every photo,
   with no model names, times or costs. Mark each answer **Right**, **Honest "not sure", or
   correctly declined**, or **Wrong**, and tick **States a brand, model, edition, size or
   condition the photo doesn't show** where it applies. Marks are kept in that browser. When every
   answer is marked, press **Download my marks**. Don't open `sealed/` before that.
6. **The result** (free):
   ```bash
   npx tsx scripts/compare-models.ts --grade compare-results-… --marks ~/Downloads/marks.json
   ```
   It refuses marks from another run or with answers still unmarked. It writes `grade.md`: per model,
   each rule with what it needs, the median time, the cost per scan, whether it meets the bar, and
   the cheapest model that does.
7. **Record** the result table, the real spend and the token check (`sealed/summary.md`, "Largest
   scan …") in `docs/AI_COSTS.md`: no photos, answers about real items, keys or account details.
   The owner test's model changes only with Luis's OK (its Worker setting `SCAN_MODEL`).

## The tooling

`worker/scripts/compare-models.ts` (`--expected`, `--grade`) with the rules in
`worker/scripts/blind-grading.ts`. Tested offline (`worker/test/blind-grading.test.ts`): expected
answers, the shuffle, a grading page with no model names, times or costs, and every rule. That
includes the bar exactly met, one answer short, an honest "not sure" on clear and on difficult
photos, one invented detail, one and two technical failures, and no winner. Also tried end to end
against a local fake API (no Anthropic call): blind output, grading in a browser, marks kept across
a reload, the marks download, and `--grade`.
