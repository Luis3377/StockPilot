import { futureDateError } from '../../domain/actions';
import { formatDate, isValidISODate, todayISO } from '../../domain/dates';
import type { ReceiptDetails } from './costs';
import { pricePaidForLine, lotTotal, type LotInput } from '../../domain/lots';
import { parseMoneyInput, formatMoney, multiplyMoney, sumMoney, toCents } from '../../domain/money';
import type { AppData, SourceDocument } from '../../domain/types';
import { validAllowance, type Allowance } from '../assistant/stream';

export type Purpose = 'purchase_document' | 'item_photo';
const headers = ['seller','documentNumber','date','currency','subtotal','tax','shipping','discount','total'] as const;
const columns = ['name','brand','identifier','condition','quantity','unitPrice','lineTotal'] as const;
type Key = typeof headers[number] | typeof columns[number];
export type Field = { value: string; printed: string; issue: string };
type Fields<K extends Key> = Record<K, Field>;
export type Line = Fields<typeof columns[number]> & {
  page: number; id: number; category: string; refund: boolean; possibleReturn: boolean;
};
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
// Compare the actual amount, preserving decimal position and ignoring harmless
// differences in grouping and trailing zeroes. Never reinterpret a barcode.
function printedIssue(key: Key, printed: string, value: string) {
  if (key === 'identifier') return digits(printed) === digits(value) ? '' : 'Check printed digits';
  const parts = printed.split(/\s*(?:@|[×x])\s*/i);
  const token = (key === 'quantity' ? parts[0] : parts.at(-1)!).replace(/^[^\d.,]+|[^\d.,]+$/g, '');
  if (key === 'quantity') return /^\d+$/.test(token) && Number(token) === Number(value) ? '' : 'Check printed digits';
  const plain = token.replace(/[\s\u00a0\u202f]/g, '');
  const decimal = /^\d{1,3}(,\d{3})+(\.\d{1,4})?$/.test(plain) ? plain.replaceAll(',', '') :
    /^\d{1,3}(\.\d{3})+,\d{1,4}$/.test(plain) ? plain.replaceAll('.', '').replace(',', '.') :
    plain.replace(',', '.');
  if (/^(?:\d+|\d*\.\d{1,4})$/.test(decimal) && Number(decimal) === Number(value)) return '';
  return digits(printed) === digits(value) ? 'Check printed decimal separator' : 'Check printed digits';
}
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
  } else if (printed && (money || key === 'quantity' || key === 'identifier')) {
    issue = printedIssue(key, printed, value) || issue;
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
  if (raw.notes !== undefined && (!record(raw.notes) || raw.notes.itemsOmitted !== 0))
    throw Error('Incomplete document. Split it into smaller documents and try again.');
  const photo = purpose === 'item_photo';
  const items = photo ? [{ ...d, page: 1 }] : d.items;
  const page = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= pages;
  if (typeof d.kind !== 'string' || d.readable !== true || !Array.isArray(d.unreadablePages) || !d.unreadablePages.every(page) ||
    !(photo ? d.kind === 'item_photo' : ['receipt','invoice','order_confirmation','packing_slip'].includes(String(d.kind))) ||
    !Array.isArray(items) || !items.length || items.length > 100) invalid();
  const draft: Draft = {
    ...fields(headers, d, photo), kind: d.kind as Draft['kind'], unreadable: d.unreadablePages, removed: false,
    items: items.map((item, id) => {
      if (!record(item) || !page(item.page)) invalid();
      const f = fields(columns, item, photo);
      const refund = !photo && (item.lineKind === 'refund' || item.lineKind === 'return' ||
        ['unitPrice','lineTotal','quantity'].some(k => {
          const raw = item[k];
          return record(raw) && [raw.asPrinted, raw.value].some(s =>
            typeof s === 'string' && /[-−(]\s*[$£€]?\s*\d|\d[-−)]$/.test(s));
        }));
      const possibleReturn = !photo && !refund && /\b(refund|return(ed)?|credit memo)\b/i.test(f.name.value + ' ' + f.name.printed);
      return { ...f, id, category: '', page: Number(item.page), refund, possibleReturn };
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
  const id = norm(sku), title = norm(name), group = norm(category);
  if (data.items.some(i => (id && (norm(i.sku) === id || norm(i.sourceIdentifier ?? '') === id)) ||
    (title && norm(i.name) === title && (!group || group === norm(i.category))))) return true;
  // Earlier receipt drafts wrote “brand · identifier” to notes on lot items only.
  if (!id) return false;
  const older = new Set(data.lots.filter(l => l.sourceDocument).flatMap(l => l.lines.map(line => line.itemId)));
  return data.items.some(i => older.has(i.id) && !i.sourceIdentifier && norm(i.notes.split(' · ').at(-1) ?? '') === id);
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
    if (l.possibleReturn) errors.push('Confirm whether line ' + (i+1) + ' is a purchase or remove it.');
    const keys = [norm(l.name.value) + '|' + norm(l.category)];
    if (norm(l.identifier.value)) keys.push('sku:' + norm(l.identifier.value));
    const duplicate = duplicateItem(data, l.name.value, l.category, l.identifier.value) ? 'Already in inventory' :
      keys.some(k => seen.has(k)) ? 'Repeated line' : '';
    keys.forEach(k => seen.add(k));
    if (duplicate) duplicates.push('Line ' + (i + 1) + ' · ' + duplicate);
    if (!photo) {
      if ((l.unitPrice.value && unit === null) || (l.lineTotal.value && total === null)) errors.push('Check the printed price on line ' + (i+1) + '.');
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
    if (discount) warnings.push('Discount applied once to the subtotal. Check the adjusted purchase price.');
    if (d.removed) warnings.push('Lines removed. Recheck purchase price, tax and shipping.');
    const seller = norm(d.seller.value);
    if (data.lots.some(l => (key && l.sourceDocument?.purchaseKey === key) || (seller && norm(l.source) === seller &&
      l.purchaseDate === d.date.value && total !== null && toCents(lotTotal(l)) === toCents(total))))
      duplicates.push('Possible duplicate purchase from this seller.');
  }
  return { warnings, errors: [...new Set(errors)], duplicates, rows };
}

export function receiptDetails(draft: Draft): ReceiptDetails {
  return {
    total: toCents(parseMoneyInput(draft.total.value) ?? 0),
    discount: toCents(parseMoneyInput(draft.discount.value) ?? 0),
    prices: draft.items.map(l => pricePaidForLine({
      quantity: quantity(l.quantity.value)!,
      lineTotal: amount(l.lineTotal.value),
      unitPrice: amount(l.unitPrice.value),
    })),
  };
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
