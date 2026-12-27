import { splitCents, type LotInput } from '../../domain/lots';
import { fromCents, multiplyMoney, parseMoneyInput, toCents } from '../../domain/money';
import { quantity, type Draft } from './review';

export type CostEdits = { method?: 'price_paid' | 'equal'; values: Record<string, string> };
export type ReceiptDetails = { total: number; discount: number; prices: (number | null)[] };
export function receiptDetails(draft: Draft): ReceiptDetails {
  return {
    total: toCents(Number(draft.total.value)),
    discount: toCents(Number(draft.discount.value)),
    prices: draft.items.map(l => {
      if (l.lineTotal.value) return toCents(Number(l.lineTotal.value));
      const q = quantity(l.quantity.value);
      return l.unitPrice.value && q ? toCents(multiplyMoney(Number(l.unitPrice.value),q)) : null;
    }),
  };
}

function finalCents(text: string) {
  const amount = parseMoneyInput(text);
  if (amount === null || !Number.isFinite(amount) || amount < 0 || amount > 1e9 ||
    fromCents(toCents(amount)) !== amount) return null;
  return toCents(amount);
}

export type ReceiptPlan = ReturnType<typeof receiptPlan>;
// Presentation only. All apportionment uses the lot module's single cent splitter.
// Never pass purchase prices as resale estimates. The form rechecks the engine
// preview against every confirmed amount before allowing its usual createLot.
export function receiptPlan(receipt: ReceiptDetails, input: LotInput, keys: string[], edits: CostEdits) {
  const canWeight = receipt.prices.length === input.lines.length &&
    receipt.prices.every(n => n !== null) && receipt.prices.some(n => n && n > 0);
  const method = canWeight ? edits.method ?? 'price_paid' : 'equal';
  const weights = input.lines.map((l,i) => method === 'equal' ? l.quantity! : receipt.prices[i]!);
  const extra = (label: string) => input.extraCosts.filter(x => x.label === label).reduce((s,x) => s + toCents(x.amount ?? 0),0);
  const tax = extra('Tax'), shipping = extra('Shipping');
  const taxes = splitCents(tax,weights), freight = splitCents(shipping,weights);
  const discounts = splitCents(receipt.discount,weights);
  const costs = splitCents(receipt.total,weights);
  const rows = input.lines.map((l,i) => {
    const key = keys[i], suggested = costs[i];
    const text = edits.values[key] ?? fromCents(suggested).toFixed(2);
    return { key, name:l.name, quantity:l.quantity!, paid:receipt.prices[i], tax:taxes[i],
      shipping:freight[i], discount:discounts[i], suggested, text, final:finalCents(text) };
  });
  const left = receipt.total - rows.reduce((sum,l) => sum + (l.final ?? 0),0);
  const problem = tax + shipping + toCents(input.purchasePrice ?? 0) !== receipt.total ?
    'The purchase price plus tax and shipping must match the receipt. Check the amounts before saving.' :
    rows.some(r => r.final === null) ? 'Correct the highlighted costs before saving.' :
    left ? 'Assign exactly the receipt total before saving.' : '';
  return { method, canWeight, rows, left, total:receipt.total, problem };
}
