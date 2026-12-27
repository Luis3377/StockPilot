import { futureDateError } from '../../domain/actions';
import { formatDate, isValidISODate, todayISO } from '../../domain/dates';
import { lotTotal, type LotInput } from '../../domain/lots';
import { formatMoney, multiplyMoney, sumMoney, toCents } from '../../domain/money';
import type { AppData, SourceDocument } from '../../domain/types';
import { validAllowance, type Allowance } from '../assistant/stream';

export type Purpose = 'purchase_document' | 'item_photo';
const headers = ['seller','documentNumber','date','currency','subtotal','tax','shipping','discount','total'] as const;
const columns = ['name','brand','identifier','condition','quantity','unitPrice','lineTotal'] as const;
type Key = typeof headers[number] | typeof columns[number];
export type Field = { value: string; printed: string; issue: string };
type Fields<K extends Key> = Record<K, Field>;
export type Line = Fields<typeof columns[number]> & { page: number; id: number; category: string; refund: boolean };
export type Draft = Fields<typeof headers[number]> & {
  kind: SourceDocument['kind']; items: Line[]; unreadable: number[]; removed: boolean;
};

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function invalid(): never { throw Error('Incomplete or invalid result. Nothing was saved. Try a clearer sample.'); }
function text(v: unknown) {
  if (v === null) return '';
  if (typeof v !== 'string' || v.length > 200 || /[\x00-\x1f\x7f]/.test(v)) invalid();
  return v.trim();
}
const blank = (): Field => ({ value: '', printed: '', issue: 'Missing' });
const digits = (s: string) => s.replace(/\D/g, '');
const amount = (s: string) => /^\d{1,9}(\.\d{1,4})?$/.test(s) ? Number(s) : null;
export const quantity = (s: string) => /^[1-9]\d{0,3}$/.test(s) ? Number(s) : null;
function readField(key: Key, raw: unknown): Field {
  if (!record(raw) || typeof raw.confidence !== 'string' || !['high','medium','low'].includes(String(raw.confidence))) invalid();
  const printed = text(raw.asPrinted);
  let value = text(raw.value);
  if (raw.missing !== null && (typeof raw.missing !== 'string' || !['not_on_document','unreadable','ambiguous'].includes(raw.missing))) invalid();
  if (raw.missing !== null || !value) return { value: '', printed, issue:
    raw.missing === 'ambiguous' ? 'Ambiguous' : raw.missing === 'unreadable' ? 'Unreadable' : 'Missing' };
  let issue = raw.confidence === 'high' ? '' : raw.confidence === 'low' ? 'Low confidence' : 'Check reading';
  const money = ['subtotal','tax','shipping','discount','total','unitPrice','lineTotal'].includes(key);
  if ((money && amount(value) === null) || (key === 'quantity' && !quantity(value)) ||
    (key === 'date' && !isValidISODate(value))) {
    value = '';
    issue = 'Unreadable';
  } else if (printed && (money || key === 'quantity' || key === 'identifier') && digits(printed) !== digits(value)) {
    issue = 'Check printed digits';
  } else if (money && printed) {
    // Equal digit sequences can still disagree by a factor of ten.
    const number = printed.replace(/[^\d.,]/g, '').replace(',', '.');
    if (amount(number) !== Number(value)) issue = 'Check printed decimal separator';
  }
  return { value, printed, issue };
}
function fields<K extends Key>(keys: readonly K[], raw: Record<string, unknown>, photo: boolean) {
  const result = {} as Fields<K>;
  for (const key of keys) {
    result[key] = photo && !['name','brand','identifier','condition'].includes(key) ? blank() : readField(key, raw[key]);
  }
  return result;
}

// Never insert extracted strings into HTML, prompts, chat history or a tool call.
export function decode(raw: unknown, id: string, purpose: Purpose, pages: number) {
  if (!record(raw) || raw.requestId !== id || !record(raw.document) || !record(raw.usage) ||
      !validAllowance(raw.usage.allowance as Allowance)) invalid();
  const d = raw.document;
  if (d.kind === 'not_a_document') throw Error('This does not look like a supported document.');
  if (d.readable === false) throw Error('Unreadable document. Retake the photo in better light.');
  const photo = purpose === 'item_photo';
  const page = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= pages;
  if (typeof d.kind !== 'string' || d.readable !== true || !Array.isArray(d.unreadablePages) || !d.unreadablePages.every(page) ||
    !(photo ? d.kind === 'item_photo' : ['receipt','invoice','order_confirmation','packing_slip'].includes(String(d.kind))) ||
    !Array.isArray(d.items) || !d.items.length || d.items.length > (photo ? 1 : 100)) invalid();
  const draft: Draft = {
    ...fields(headers, d, photo), kind: d.kind as Draft['kind'], unreadable: d.unreadablePages, removed: false,
    items: d.items.map((item, id) => {
      if (!record(item) || !page(item.page)) invalid();
      const f = fields(columns, item, photo);
      const refund = !photo && (item.lineKind === 'refund' || /\b(refund|return(ed)?|credit memo)\b/i.test(f.name.value + ' ' + f.name.printed) ||
        [f.unitPrice,f.lineTotal,f.quantity].some(x => /[-−(]\s*[$£€]?\s*\d|\d[-−)]$/.test(x.printed)));
      return { ...f, id, category: '', page: Number(item.page), refund };
    }),
  };
  return { draft, allowance: raw.usage.allowance as Allowance };
}
const norm = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export async function purchaseKey(seller: string, number: string) {
  if (!norm(seller) || !norm(number)) return '';
  const bytes = new TextEncoder().encode(JSON.stringify([norm(seller), norm(number)]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
export function duplicateItem(data: AppData, name: string, category: string, sku = '') {
  return data.items.some(i => sku ? i.sku.toLowerCase() === sku.trim().toLowerCase() :
    !!norm(name) && norm(i.name) === norm(name) && (!category || norm(category) === norm(i.category)));
}
export function check(d: Draft, data: AppData, hashes: string[], currency: string, key: string, today = todayISO()) {
  const photo = d.kind === 'item_photo';
  const warnings: string[] = [], errors: string[] = [], duplicates: string[] = [];
  const money = (n: number) => formatMoney(n, currency);
  if (!d.items.length) errors.push('Add at least one line.');
  if (d.unreadable.length) warnings.push('Unreadable pages — ' + d.unreadable.join(', ') + '. Check for missing lines.');
  if (new Set(hashes).size !== hashes.length) duplicates.push('A photo was selected twice.');
  const same = [...data.lots, ...data.items].find(i => i.sourceDocument &&
    [i.sourceDocument.sha256, ...(i.sourceDocument.otherPages ?? [])].some(h => hashes.includes(h)));
  if (same?.sourceDocument) duplicates.push('You added this file on ' + formatDate(same.sourceDocument.addedAt) + '.');
  const lines: number[] = [];
  const seen = new Set<string>();
  const rows = d.items.map((l, i) => {
    const q = quantity(l.quantity.value), unit = amount(l.unitPrice.value), total = amount(l.lineTotal.value);
    if (!q || !l.name.value.trim()) errors.push('Line ' + (i + 1) + ' needs a name and whole quantity.');
    if (l.refund) errors.push('Remove refund lines and check the purchase price before reviewing.');
    const k = l.identifier.value ? 'sku:' + norm(l.identifier.value) : norm(l.name.value) + '|' + norm(l.category);
    const duplicate = duplicateItem(data, l.name.value, l.category, l.identifier.value) ? 'Already in inventory' :
      seen.has(k) ? 'Repeated line' : '';
    seen.add(k);
    if (duplicate) duplicates.push('Line ' + (i + 1) + ' · ' + duplicate);
    if (!photo) {
      if (total !== null) lines.push(total);
      if (q && unit !== null && total !== null && toCents(multiplyMoney(unit, q)) !== toCents(total))
        warnings.push('Line ' + (i + 1) + ' comes to ' + money(multiplyMoney(unit, q)) + ' but shows ' + money(total) + '.');
    }
    return duplicate;
  });
  if (!photo) {
    if (d.currency.value !== currency) errors.push('Confirm the document is in ' + currency + '. StockPilot never converts currencies.');
    if (!isValidISODate(d.date.value) || futureDateError(d.date.value, today, 'Purchase date')) errors.push('Enter a valid purchase date through today.');
    const subtotal = amount(d.subtotal.value), total = amount(d.total.value);
    const tax = amount(d.tax.value), shipping = amount(d.shipping.value), discount = amount(d.discount.value);
    for (const f of [d.subtotal,d.tax,d.shipping,d.discount,d.total]) {
      if (f.value && amount(f.value) === null) errors.push('Use nonnegative amounts with up to four decimal places.');
    }
    if (lines.length !== d.items.length) warnings.push('Some line totals are missing. Verify the purchase price.');
    else if (subtotal !== null && toCents(sumMoney(lines)) !== toCents(subtotal))
      warnings.push('Lines add up to ' + money(sumMoney(lines)) + ' but the subtotal is ' + money(subtotal) + '.');
    if (subtotal === null || total === null) warnings.push('Missing subtotal or total. Check the amount paid.');
    const basis = subtotal ?? (lines.length === d.items.length ? sumMoney(lines) : null);
    if (basis !== null && total !== null) {
      const computed = sumMoney([basis, tax ?? 0, shipping ?? 0, -(discount ?? 0)]);
      if (toCents(computed) !== toCents(total)) warnings.push((subtotal === null ? 'Lines' : 'Subtotal') +
        ' plus extras less discount is ' + money(computed) + ' but the total is ' + money(total) + '.');
    }
    if (discount) warnings.push('Discount shown for reference. Enter the adjusted purchase price yourself.');
    if (d.removed) warnings.push('Lines removed. Recheck purchase price, tax and shipping.');
    const seller = norm(d.seller.value);
    if (data.lots.some(l => (key && l.sourceDocument?.purchaseKey === key) || (seller && norm(l.source) === seller &&
      l.purchaseDate === d.date.value && total !== null && toCents(lotTotal(l)) === toCents(total))))
      duplicates.push('Possible duplicate purchase from this seller.');
  }
  return { warnings, errors: [...new Set(errors)], duplicates, rows };
}

export function lotInput(d: Draft, price: number): LotInput {
  const extraCosts = (['tax','shipping'] as const).flatMap(k => {
    const n = amount(d[k].value);
    return n ? [{ label: k === 'tax' ? 'Tax' : 'Shipping', amount: n }] : [];
  });
  return { name: d.seller.value || 'Purchase', source: d.seller.value, purchaseDate: d.date.value,
    purchasePrice: price, notes: '', method: 'equal', extraCosts,
    lines: d.items.map(l => ({ name: l.name.value, quantity: quantity(l.quantity.value), category: l.category,
      condition: l.condition.value, estimatedUnitValue: null, notes: [l.brand.value, l.identifier.value].filter(Boolean).join(' · ') })) };
}
