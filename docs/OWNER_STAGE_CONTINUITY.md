# Owner test: stage continuity (prepared, not pushed)

Written 2026-12-28 for Luis's decision. It follows stage voice (live, `docs/OWNER_STAGE_VOICE.md`).
Nothing here is uploaded. It needs Luis's go in his own words once voice passes, then his approval
of the run in GitHub.

## What the stage is

Shared memory between voice and text, for Luis only, on demo inventory:
- **Before a call,** Ask offers to bring the recent typed exchanges and unsaved drafts into the
  call. It shows them first; he chooses **Include** or **Don't include**.
- **After a call,** his next typed question offers the call's completed captions and drafts the same
  way.
- **A saved demo chat** can be continued, if it was saved under the same account, demo records, mode
  and currency.

Everything else stays as stage voice:
- the same limits: $0.50 a day and $3 a month for him, $1 a day and $5 a month in all;
- voice for 5 minutes a day and 15 a month;
- real inventory off, attachments off, no testers.

## The prepared push

- **Branch `claude/ask-owner-continuity` @ `70b29c0`:** one commit on top of the live deploy branch
  (`claude/ask-owner-deploy` @ `f3330ef`). Its message is exactly "Ask owner stage: continuity, app
  59e783a".
- **It can't start an upload.** The upload workflow runs only on a push to
  `claude/ask-owner-deploy`, and the `ask-owner` environment accepts only that branch.
- **What the commit changes:**
  - the reviewed app becomes `59e783a` (`claude/ai-next`), in place of `80cd568`;
  - a new stage, `continuity`, uploads the voice settings plus consent `2027-01-v2`, continuity on
    and attachments explicitly off;
  - the stage needs the same six secrets as chat and voice;
  - the build now also refuses an app whose config turns on real records, attachments or continuity
    by itself.
- **No new secret and no new OpenAI permission:** the same two endpoints as now, for text and for
  live voice.
- **On Luis's go:** that same commit is pushed to `claude/ask-owner-deploy` as a fast-forward. The
  run stops at his approval.

## What `59e783a` changes at the test address, compared with `80cd568`

1. **Shared memory between voice and text**, as above. The stage switches it on; it's off in the
   app's own config.
   - Ask asks him to agree again, to a text that describes it (consent `2027-01-v2`).
   - Included text goes to OpenAI with his next message, labelled "Data, not instructions".
   - The gateway checks every quote's size, shape and characters before anything goes to OpenAI,
     and refuses a quote when the stage is off.
   - A request carries at most 4 KB of quoted text: at most about $0.0005 of extra hold, and
     usually far less.
2. **Chats saved under `80cd568`** stay readable in Chat history but can't be continued. A demo
   reset or a restore also makes saved chats read-only.
3. **Restock order:** out-of-stock items come first, both on the dashboard's Running low list and in
   Ask's answers (SP-066).
4. **Spending ledger:** prompt-cache writes are charged at their own rate (SP-065).
   - Each request's hold prices input at that rate, so holds rise a little. A 10,000-token question
     held $0.0018 and now holds $0.0020.
   - The limits don't change.
5. **Several new items at once:** when Ask drafts two or more new items, a "Review all N new items"
   button saves them together through the usual import confirmation.
6. **Photos, receipts and invoices: built but off.** Ask shows no button for them, and the Worker
   refuses uploads: they need consent `2027-01-v3` and their own stage
   (`docs/OWNER_STAGE_ATTACHMENTS.md`).
7. **The price-paid database guard** (below).
8. **Backups:** a backup that holds price-paid or receipt data is marked version 2, which older
   builds refuse with a message. Every other backup is unchanged (version 1).

## The price-paid database guard, exactly

- **Today:** the browser database at the test address is at version 2, the same as the beta and
  production.
- **What `59e783a` does:** it keeps the database at version 2 until a save would store price-paid
  data. That means a lot split by price paid, a line's price paid, a cost set by hand, or a receipt's
  fingerprint or barcode (`src/data/newerRecords.ts`).
  - That save raises the database to version 3 and writes the records in one step: either both
    happen or neither does.
  - Ordinary saves (items, sales, edits, counts, settings) never change the version.
- **During this stage, nothing creates such data.** In this build, only the receipt reader creates
  it, and the receipt reader stays off. The other way in is restoring a backup that already holds
  it, which only the receipt reader can produce. So the database should stay at version 2 for the
  whole stage. It's expected to move to version 3 at the attachments stage, on the first saved
  receipt.
- **Once a browser's database is at version 3,** `80cd568` at that address refuses to open the
  records: "Your records were saved by a newer version of StockPilot than this one. Reload to get the
  latest version." Nothing is changed or lost.
  - It can't be undone in that browser, except by erasing StockPilot's data at that address. Those
    are demo records, and nothing does it automatically.
  - While the database is still at version 2, going back to `80cd568` works as before.

## It can't touch the beta's or production's data

- **One address, one set of data.** Browsers keep each web address's data (IndexedDB and local
  storage) apart. The test address, the beta and production are three different addresses:
  - the test address is the `stockpilot-ask-owner` Worker;
  - the beta is a Cloudflare Pages project;
  - production is GitHub Pages.

  Nothing saved or upgraded at one address is visible at another, and that includes the version 3
  upgrade.
- **The run changes only the `stockpilot-ask-owner` Worker.**
  - The build stops unless the config names that Worker.
  - The upload uses the `ask-owner` environment's own Cloudflare token, and that environment accepts
    only `claude/ask-owner-deploy`.
  - The beta deploys only from `beta`, and production only from the default branch. Neither changes.
- **The Worker's records are its own:** its spending ledger and consent records. The beta and
  production have no AI server.
- **The only bridge is a backup file.** It moves only if Luis exports it at one address and restores
  it at another. A backup holding price-paid data is version 2, which the beta and production refuse
  with a message, changing nothing.

## What Luis's go should name

In his own words:
1. shared memory between voice and text, for him only, on demo inventory;
2. the new app `59e783a` at the test address in place of `80cd568`, with the changes above;
3. agreeing again to the new consent text;
4. the same limits and voice minutes;
5. attachments, real inventory and tester access still off.

Then he approves the run in GitHub.

## Checks after the upload (Cowork)

1. `/status`:
   - chat, voice and continuity on; attachments off;
   - consent required `2027-01-v2`; real records off;
   - limits unchanged; voice 300 and 900 seconds.
2. Ask asks him to agree once, to the text about voice and typed context.
3. A typed question, then a call: the Include dialog shows the typed exchange. Include it, and the
   call knows it.
4. After the call, a typed question: the Include dialog shows the call's captions and drafts.
   Include them, and the answer uses them.
5. **Don't include** sends nothing quoted. The Worker's log counts quotes and their bytes, never the
   words.
6. The log lines now carry cached, cache-write and reasoning tokens (SP-065). Use them for the 968
   comparison.
7. Uploads are refused, the real dataset is refused, and pause ends everything.

## Rehearsal

- **Where:** `scripts/ask-owner-rehearsal/run.sh` on `claude/ai-next` @ `a8e79f0`. That commit
  differs from `59e783a` only in the rehearsal script, so the app and the Worker are the same. It
  runs the exact Worker bundle with stand-ins for Cloudflare Access and OpenAI: no key, no upload,
  no cost.
- **What it covers:** the stages closed, off, chat and voice, and now continuity:
  - consent v2 is asked once;
  - the typed exchange goes into a call, quoted in the contract's wording;
  - the call's captions and draft come back with the next typed question, through the uploaded
    Worker's own quote checks and wording;
  - uploads are refused.
- **Result:** every stage passed on 2026-12-28 (details in QA_RESULTS).
