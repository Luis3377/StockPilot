# Owner test: what an attachments stage would need (draft)

A draft for Luis's decision, written 2026-12-28. Nothing here is built for a stage or deployed.
It follows stage chat (live) and stage voice (`docs/OWNER_STAGE_VOICE.md`). The gateway's route and
rules are in `docs/ai/ATTACHMENTS.md` on `claude/ai-core`.

## What it is

In the Ask screen, for Luis only, on demo records:
- **Item photos:** up to 4 photos of one item, read into a draft item.
- **Purchase documents:** a photo of a receipt, or a PDF of up to 10 pages that the browser turns
  into page images (pdf.js, already in the app, runs in the browser only). Read into a draft
  purchase, split by price paid as Luis approved.

Every draft opens in the usual form for review. Nothing is saved until he saves it.

## What has to happen first

1. **The browser side: built.** `80cd568` reads documents only on `localhost`. ChatGPT's
   `codex/ai-attachments-owner` @ `36a1620` switches that to the server's `features.attachments`,
   still off by default. I reviewed it and merged it into `claude/ai-next` @ `59e783a`. Still to
   do: the fake-OpenAI rehearsal and Cowork's full run on that commit.
2. **Consent: built.** `36a1620` adds consent `2027-01-v3`, and the Worker refuses uploads without
   it. Its text says that:
   - photos and documents go to OpenAI as preview images;
   - only made-up examples may be used;
   - OpenAI may keep them for up to 30 days.

   It doesn't say that a flagged image can be kept longer (below); I've suggested that line to
   ChatGPT. Luis agrees again in the app.
3. **Worker config in the candidate** (`wrangler.ask-owner.toml`):
   - `AI_ATTACHMENTS_ENABLED = "false"` stays as shipped, and the stage sets it, with
     `CONSENT_VERSION` `2027-01-v3`;
   - add `AI_PERSON_DOCUMENTS_PER_DAY = "20"` (proposed; the code's default is 30);
   - add `AI_ATTACHMENT_MAX_PAGES = "10"`.
4. **The workflow on the deploy branch.**
   - A new stage value that adds `--var AI_ATTACHMENTS_ENABLED:true`. Whether voice stays on with it
     is part of the go.
   - `REVIEWED_COMMIT` moves to the candidate. That is a workflow change, so it's its own go and run.
5. **A one-way move for that address.** The candidate includes the price-paid database guard.
   - The first receipt saved with a price-paid split raises that browser's database at the owner
     address to version 3.
   - After that, `80cd568` at that address says "saved by a newer version". Demo records only, but
     it can't be undone in that browser.
   - So once the address moves to the candidate, later stages (voice included) stay on it or newer.
6. **No new OpenAI permission.** Images go inline to the same Responses endpoint as chat, not
   through the Files API.

## Cost

`gpt-6-luna` costs $0.10 per million input tokens and $0.50 per million output tokens (OpenAI's
pricing page, read 2026-12-28). Images are billed as input tokens at that price.

| Request | Gateway holds (worst case) | Likely |
| --- | --- | --- |
| 1 item photo | $0.0035 | about $0.001 |
| 4 item photos | $0.0064 | about $0.002 |
| 1-page receipt | $0.0042 | about $0.001 |
| each further page | +$0.0011 | +$0.0003 to $0.0005 |
| 10-page invoice | $0.0137 | about $0.004 to $0.005 |

- **So: about a tenth of a cent a photo, and a few hundredths of a cent a page.**
- **Where the "holds" come from:** the gateway's own functions (`extractReservation` in
  `worker/src/gateway/attachments.ts` on `claude/ai-next` @ `59e783a`) on 2048-pixel images. That
  covers the instructions and schema at one token a byte and each image at its bound, all at the
  cache-write price ($0.125 a million, SP-065), and 4,000 output tokens.
- **Why the holds are three to four times the likely cost:**
  - `gpt-6-luna` isn't in OpenAI's image-token table yet.
  - OpenAI's nearest documented models (`gpt-5.6-luna` and `-terra`) count 1.2 tokens a 32-pixel
    patch, at most 2,500 patches at "high" detail. That is about 3,000 tokens an image, which is
    what "Likely" assumes.
  - The gateway instead assumes 2.5 tokens a patch with no patch limit: up to 7,696 tokens for a
    2048 × 1536 image.
  - "Likely" also assumes 500 to 1,500 output tokens for a photo or a receipt, and up to 4,000 for a
    10-page invoice.
- **If a bill ever exceeds its hold,** it's recorded as an overrun. The first sample photo checks
  this: Cowork compares its recorded usage with its hold.

## How it stays inside $0.50 a day

1. **Every request holds its worst case before OpenAI is called,** then settles to the real cost.
   - The ledger refuses a request that might not fit what's left of his day ($0.50) and month ($3).
   - That allowance is shared with chat and voice, under the $1 a day and $5 a month total.
2. **The daily document count stops first.** At the holds, $0.50 would cover 141 single photos,
   120 one-page receipts or 36 ten-page invoices.
   - At 20 a day, even 20 ten-page invoices hold $0.27, leaving $0.23 for chat and voice.
   - Twenty ordinary receipts cost about $0.02 to $0.03.
3. **Limits are checked before anything is held.** Too large, too many pages and the wrong type
   are refused first: at most 4 photos or 10 pages, 2 MB an image, 12 MB in all, 2048 pixels a side,
   JPEG, PNG or WebP.
4. **Real records are refused** (409, `ALLOW_REAL_RECORDS` stays false).
5. **Backstops:** pause ends everything at once, and OpenAI's project hard limit stops at $5 a
   month.

## OpenAI's retention for what's uploaded

From OpenAI's data controls page, read 2026-12-28:

- **Nothing to delete:** pages and photos are sent inline in the request with `store: false`, so
  OpenAI keeps no application state for it. Nothing is uploaded through the Files API, where files
  stay until deleted.
- **Abuse monitoring:** logs of API inputs, images included, are kept for up to 30 days, as for
  chat.
- **Flagged images:** images and files are scanned for child sexual abuse material on submission.
  A flagged image is kept for manual review, even under zero retention.
- **No training:** API data isn't used to train OpenAI's models unless the account opts in.
- **Zero retention or modified abuse monitoring** needs OpenAI's prior approval (through its sales
  team). Even then, image and file inputs can be kept "in rare cases". Not needed for sample
  documents; worth asking OpenAI before any real ones.
- **StockPilot's side:**
  - The gateway stores nothing. Its logs hold counts, tokens and cost, never an image or a field
    value.
  - The browser keeps the images in memory while the draft is open. Only a fingerprint (SHA-256) is
    saved with the purchase.

## What Luis decides

1. Photos and documents for him only, on demo records, with **sample documents only**. The server
   can't tell a real receipt from a sample one. A photo of a real receipt is real data, which needs
   his separate approval.
2. The daily document count (proposed 20) and the page limit (10).
3. Moving the owner address to the new candidate, one-way in his browser (above).
4. The new consent text, which he agrees to again in the app.
5. His approval of the run in GitHub.

## Checks after the upload (Cowork)

1. `/status`: `features.attachments` true, documents 0 of 20 today, real records off.
2. One sample photo becomes a draft item. Save it, then check its recorded usage against its hold.
3. A sample 2-page PDF receipt becomes a draft purchase with a price-paid split. Check it, save it.
4. Refused before any cost: an 11-page PDF, a 3 MB image, a GIF.
5. The real dataset is refused. Pause ends the stage.

## Order

After text and voice work. Attachments revision 2 (long documents, refunds, `docs/ai/ATTACHMENTS.md`
§5a) isn't needed for this stage. §9's cost table in `docs/ai/ATTACHMENTS.md` predates the 2.5×
bound; the numbers here replace it, and I'll correct §9 with the next gateway change.
