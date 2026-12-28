import type { AppData } from '../domain/types';

/**
 * Records that an older build would damage. Every build before price paid (production `281d57b`,
 * the beta up to `12e628e`) reads a split method it doesn't know as "by estimated value", drops
 * fields it doesn't know, and writes its whole copy of a dataset back on its next save.
 *
 * Such records make a backup version 2 (`backupVersionFor`), which older builds refuse. They also
 * raise the browser database to version 3 on the save that first holds them (`storage.ts`), which
 * older builds let go of or refuse. See docs/PRICE_PAID_GUARD.md. Returns what they are, or null.
 */
export function newerRecords(data: AppData): 'price_paid' | 'documents' | null {
  const pricePaid = data.lots.some(
    (lot) =>
      lot.method === 'price_paid' ||
      lot.lines.some((l) => l.pricePaid != null || l.adjustedFrom != null) ||
      lot.history.some(
        (h) =>
          h.previousMethod === 'price_paid' ||
          h.newMethod === 'price_paid' ||
          h.lines.some((c) => c.previousPricePaid != null || c.newPricePaid != null),
      ),
  );
  if (pricePaid) return 'price_paid';
  // From the receipt and photo reader (ChatGPT's attachments work): the document a lot or item came
  // from (its fingerprint, for the duplicate check) and an item's reviewed barcode or SKU. Read by
  // name because this branch doesn't define them; sanitize.ts validates them where they're defined.
  const has = (record: object, key: string) => (record as Record<string, unknown>)[key] != null;
  const documents =
    data.lots.some((lot) => has(lot, 'sourceDocument')) ||
    data.items.some((item) => has(item, 'sourceDocument') || has(item, 'sourceIdentifier'));
  return documents ? 'documents' : null;
}
