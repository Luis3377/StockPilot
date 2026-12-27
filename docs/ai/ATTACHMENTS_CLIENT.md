# Ask attachment client · review notes

Branch `codex/ai-attachments` starts at `3d45795` independently of
`codex/ai-polish`. The browser draft follows [ATTACHMENTS.md at
b139293](https://github.com/Luis3377/StockPilot/blob/b139293/docs/ai/ATTACHMENTS.md).
No service is deployed. There is no extraction route in the shipping gateway.
Use made-up data only. The Playwright tests intercept the API and provide the
status flag, limits and structured results. No key is needed.

## Reproduce locally

Install dependencies with `npm ci` and use a locally installed Playwright Chromium.
Run the following in the repository root.

```sh
npm run typecheck
npm test
npx playwright test e2e/attachments.spec.ts e2e/ask-ai.spec.ts
bash scripts/beta-ai-guard-check/run.sh
```

Use Playwright UI mode to inspect the mocked screens. On the isolated Ask build
the new picker needs loopback, demo mode, an enabled AI switch, valid consent,
the attachments flag and limits. The public and private beta builds omit the
picker and PDF reader. Practice lessons keep their existing Ask lock.
CSV continues through StockPilot's local importer. Column names stay local too.

## For Claude Code before any live trial

- **Section 4** uses image pages only. Do not send a PDF text layer, file name,
  original metadata, browser fingerprint or column values. Each selected source
  is limited to 32 MiB before decoding. Photos selected together describe one
  item or purchase. Add file queues up to ten independent documents. Selection
  and preview never submit. Cancelling a request drops the result without retry.
  Each subsequent document requires its own permission. A local abort cannot
  ensure provider work has stopped once a future gateway accepts a request.
- **Section 5** needs a completeness indicator and a refund/return marker.
  A 4,000-token budget cannot reliably hold 100 verbose lines. Agree on bounded
  batches or a compact representation, accounting for reservations first.
  Never publish truncated JSON. A structurally valid answer can still omit
  lines. The client checks source page indices, response IDs, amount syntax,
  field quality and arithmetic. It treats all document strings as inert text.
  The mock uses the seven named fields and a one-based page for purchases.
  For photos it reads name, identifier, brand and condition only. Quantity
  and cost are manually supplied. Refund indicators block review until those
  rows are removed. The current fallback checks the printed sign and common
  refund labels. It cannot recover a sign the extractor dropped.
- **Section 8** stores one original SHA-256 per source file. The first is
  `sourceDocument.sha256` and up to three more are in `otherPages`. An optional
  `purchaseKey` is a digest of normalized seller and document number. It allows
  repeat detection without storing the printed number. Backup restore projects
  only these fields, kind and local date. Older backups remain readable. The
  previews and raw extraction do not enter chat, the database or backups.
- **Pricing** remains Luis's decision. The existing lot form starts with a
  per-unit equal split. Printed prices never populate estimated resale values.
  A discount or removed line clears the purchase-price box. The reviewer supplies
  the adjusted amount. Labelled tax and shipping are removable in the lot form.
  No currency conversion takes place. No item is saved by an extraction.
- **Text batches** accept up to 100 unsaved cards. A purchase call above 20
  lines returns compact draft IDs in original order under the existing output
  limit. The argument parser permits up to 96 KiB. No provider output, spending,
  or HTTP budget was raised. Pending purchases can be checked in one list and
  confirmed through the inventory import form. Sales and saved-record edits
  still need their individual review forms. Cross-mode context remains separate.
- **Disclosure** requires a new agreed consent version and explicit authorization
  before real AI, real files, tester access or deployment. The mock screen
  identifies the local test and discloses the possible 30-day misuse review.
  The real gateway must independently enforce sign-in, consent, demo-only
  status, content validation, timeouts, rate and spend caps.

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
