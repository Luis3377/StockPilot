# Ask attachment client · review notes

Branch `codex/ai-attachments-owner` starts at `4c2de7e`. It changes no
deployment settings. The Playwright fixture in `e2e/localGateway.ts` serves
the real Ask build and sends extraction and chat requests through the Worker
handler on loopback. It supplies a test identity, temporary ledger and local
fake OpenAI upstream. Only the attachment suite sets AI_ATTACHMENTS_ENABLED.
Use made-up samples only. No key is needed.

## Reproduce locally

Install dependencies with `npm ci` and use a locally installed Playwright Chromium.
Run the following in the repository root.

```sh
npm run typecheck
npm test
npx playwright test e2e/attachments.spec.ts e2e/ask-ai.spec.ts e2e/ask-gateway.spec.ts e2e/lots.spec.ts e2e/ask-voice.spec.ts
bash scripts/beta-ai-guard-check/run.sh
```

Use Playwright UI mode to inspect the screens. On the isolated Ask build
the picker needs demo mode, an enabled AI switch, fresh agreement to
`2027-01-v3`, and a successful status with `features.attachments === true`,
a user scope and valid image limits. The hostname no longer grants access. The public and private beta builds omit the
picker and PDF reader. Practice lessons keep their existing Ask lock.
CSV continues through StockPilot's local importer. Column names stay local too.

## For Claude Code before any live trial

- **Section 4** uses image pages only. Do not send a PDF text layer, file name,
  original metadata, browser fingerprint or column values. Each selected source
  is limited to 32 MiB before decoding. Photos selected together describe one
  item or purchase. Add file queues up to ten independent documents. Selection
  and preview never submit. Cancelling a request drops the result without retry.
  Each subsequent document requires its own permission. A local abort cannot
  ensure provider work has stopped once the gateway accepts a request.
- **Section 5** uses the single-response schema at `8563bfe`. I agree with
  §5a's proposed compact upstream format, explicit line kinds, completeness
  and printed-count checks, and continuations of up to 25 lines. These still
  need a gateway revision and corresponding browser handling. Check consistent
  headers and the assembled count before allowing review. One 100-line
  synthetic response tests rendering and saving, but cannot establish that
  a real document fits 4,000 output tokens. The gateway refuses a cut-off
  response even when its partial output looks valid.
  The client checks source page indices, response IDs, amount syntax,
  field quality and arithmetic. It treats all document strings as inert text.
  The reviewer supplies quantity and cost for an item photo.
  A positive itemsOmitted count blocks the entire result. A negative line
  or explicit refund requires removal. A name such as “Return address labels”
  can be confirmed as a purchase. A lost sign still requires human review.
- **Section 8** stores one original SHA-256 per source file. The first is
  `sourceDocument.sha256` and up to three more are in `otherPages`. An optional
  `purchaseKey` is a digest of normalized seller and document number. It allows
  repeat detection without storing the printed number. Backup restore projects
  only these fields, kind and local date. Older backups remain readable. The
  previews and raw extraction do not enter chat, the database or backups.
  A reviewed supplier code persists separately as Item.sourceIdentifier.
  Compare both name/category and identifier (including SKU). Older imported
  lot notes can supply an exact identifier. No match changes a record.
- **Pricing** defaults to By price paid with complete, nonzero total weights.
  A missing line price uses quantity times unit price where available.
  Unknown prices or all-zero prices fall back to Equal split per unit.
  Shared discounts reduce the purchase price once. Removed lines require a
  price check. No currency conversion or inferred resale estimate is used.
  The review form uses `pricePaidForLine` and `previewLot` from the lot
  engine. It shows the whole receipt's extras and each line’s share, avoiding
  independent rounding. An edit sets `adjustedCost` only where it changes
  the suggestion. An invalid edit, mismatched receipt or unbalanced total
  blocks Save. Before the transaction writes, the form compares the created
  method, quantities, prices, allocated cents and unit costs with the review.
  The browser tests verify the saved lot and inventory items through backup
  and restore, including a version 1 file from before lot support.
- **Text batches** accept up to 100 unsaved cards in calls of at most 20.
  No provider output, spending or HTTP budget was raised. Pending purchases
  can be checked in one list and confirmed through the inventory import form.
  Sales and saved-record edits still need their individual review forms.
  AT-04 exercises five signed calls of 20 and a final reply under the real
  six-round limit and 1,500 output-token ceiling. The fake upstream reports
  full output usage on each tool response. A token cutoff retains completed
  drafts, discards partial text and asks for shorter lists.
- **Disclosure** covers sending photo and document previews to OpenAI,
  possible 30-day retention and optional chat and voice context. The Worker
  requires both `AI_ATTACHMENTS_ENABLED=true` and `CONSENT_VERSION=2027-01-v3`
  for extraction, in addition to normal gateway checks. Earlier agreements do
  not carry forward. The browser rechecks uncached status on opening the picker
  and before each upload, including queued files. Failure, withdrawal, a changed
  account or changed image limits closes the picker. A flag change alone leaves
  v3 chat usable. The Worker independently checks consent and restricts extraction
  to demo data even if other endpoints allow real records.
- The owner-only stage still requires separate authorization before any upload
  of the build, paid test or change to access. Keep using made-up samples.

## Dependencies and fixtures

Mozilla `pdfjs-dist` 6.5.438 is Apache-2.0. The installed package is about
37.6 MB unpacked. Its minified reader plus worker measured 1.75 MB before
compression, about 516 KB gzipped. The reader is lazy and its worker is a
same-origin asset. The optional MIT Node canvas dependency is excluded from
the browser. XLSX remains deferred pending library review. Export as CSV.

The synthetic fixtures in `e2e/sampleDocuments.ts` are generated JPEGs and
PDFs encoded as base64. The invoice contains a deliberately misleading printed
instruction. The response mock supplies its text as a field. The browser tests
demonstrate isolation and review, not real OCR quality or model behavior.
