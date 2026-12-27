import { previewLot, type LotInput } from '../../domain/lots';
import { isDomainError } from '../../domain/errors';
import { fromCents, parseMoneyInput, toCents } from '../../domain/money';

export type CostEdits = { method?: 'price_paid' | 'equal'; values: Record<string, string> };
export type ReceiptDetails = { total: number; discount: number; prices: (number | null)[] };

function finalCents(text: string) {
  const amount = parseMoneyInput(text);
  if (amount === null || !Number.isFinite(amount) || amount < 0 || amount > 1e9 ||
    fromCents(toCents(amount)) !== amount) return null;
  return toCents(amount);
}

export type ReceiptPlan = ReturnType<typeof receiptPlan>;
// Keep the engine's unedited suggestion visible while the reviewer is moving
// cents between lines. Only a second, balanced engine preview can enable Save.
export function receiptPlan(receipt: ReceiptDetails, base: LotInput, keys: string[], edits: CostEdits, today?: string) {
  const canWeight = receipt.prices.length === base.lines.length &&
    receipt.prices.every(n => n !== null) && receipt.prices.some(n => n !== null && n > 0);
  const method = canWeight ? edits.method ?? 'price_paid' : 'equal';
  const input: LotInput = { ...base, method, lines: base.lines.map((l,i) =>
    ({ ...l, pricePaid: receipt.prices[i], adjustedCost: null })) };
  const suggestion = previewLot(input, today);
  const rows = suggestion.lines.map((line,i) => {
    const key = keys[i], suggested = toCents(line.splitCost);
    const text = edits.values[key] ?? line.splitCost.toFixed(2);
    const final = finalCents(text);
    if (final !== null && final !== suggested) input.lines[i].adjustedCost = fromCents(final);
    return { key, name:input.lines[i].name, quantity:line.quantity, paid:line.pricePaid, share:line.share,
      suggested, text, final };
  });
  const left = receipt.total - rows.reduce((sum,l) => sum + (l.final ?? 0),0);
  let problem = toCents(suggestion.total) !== receipt.total ?
    'The purchase price plus tax and shipping must match the receipt. Check the amounts before saving.' :
    rows.some(r => r.final === null) ? 'Correct the highlighted costs before saving.' : '';
  let preview = suggestion;
  if (!problem && Object.keys(edits.values).length) {
    try { preview = previewLot(input, today); } catch (e) {
      if (!isDomainError(e)) throw e;
      problem = e.fields.allocation ?? e.message;
    }
  }
  return { method, canWeight, rows, left, total:receipt.total, discount:receipt.discount, problem, input, preview: problem ? null : preview };
}
