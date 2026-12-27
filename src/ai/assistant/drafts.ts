import { roundUnitCost, saleUnitCost } from '../../domain/actions';
import { computeSale } from '../../domain/calc';
import { isValidISODate } from '../../domain/dates';
import { newId } from '../../domain/ids';
import { lotForItem } from '../../domain/lots';
import { exactPerUnit, multiplyMoney, parseMoneyInput } from '../../domain/money';
import type { Item, Sale } from '../../domain/types';
import type { ItemDraft } from '../../domain/voice';
import type { CalcContext } from '../../insights/calculations';
import { salesEnabled } from '../../lib/modes';
import { amount, failure, missing, noSales } from './read';
import type { Args, ToolCall } from './tools';

type Line = Args<'propose_purchase'>['items'][number];
type Sell = Args<'propose_sale'>;
type Changes = Args<'propose_change'>['changes'];
type Proposal = Extract<ToolCall, { name: `propose_${string}` }>;
type Target = { itemId?: string; saleId?: string; updatedAt?: string };
type Purchase = { kind: 'purchase'; fields: Line; item: ItemDraft & { category: string }; total: number };
type SaleCard = { kind: 'sale'; fields: Sell; total: number; name: string; sku: string; profit: number; otherExpenses: number };
export type Card = { id: string } & Target & (Purchase | SaleCard);
const invalid = (message: string) => failure('invalid', message);
const validDate = (value: string | null, today: string) => value === null || (isValidISODate(value) && value <= today);

function purchase(ctx: CalcContext, fields: Line, target: Target, id: string): Card | ReturnType<typeof invalid> {
  const { quantity, total_cost, unit_cost, source, condition, category, purchase_date } = fields;
  if ((total_cost === null) === (unit_cost === null)) return invalid('Clarify the cost per unit or the total.');
  if ((!quantity && !target.itemId) || (!quantity && total_cost !== null)) return invalid('Check the quantity.');
  if (!validDate(purchase_date, ctx.today)) return invalid('Check the purchase date.');
  if ((condition?.length ?? 0) > 80 || (category?.length ?? 0) > 80) return invalid('Shorten the category or condition.');
  const unitCost = unit_cost ?? roundUnitCost(exactPerUnit(total_cost!, quantity));
  const total = multiplyMoney(unitCost, quantity);
  if (total_cost !== null && total !== total_cost) return invalid('That total cannot be split exactly. Check the unit cost.');
  return { id, kind: 'purchase', ...target, fields, total, item: { name: fields.name.trim(), quantity, unitCost,
    source: source?.trim() ?? '', purchaseDate: purchase_date ?? (target.itemId ? '' : ctx.today),
    condition: condition?.trim() ?? '', category: category?.trim() ?? '' } };
}

function sale(ctx: CalcContext, fields: Sell, target: Target, id: string): Card | ReturnType<typeof invalid> {
  if (!salesEnabled(ctx.settings)) return noSales();
  const { item_id, quantity, total_price, unit_price, fees, shipping, sale_date, platform } = fields;
  const item = ctx.data.items.find(i => i.id === item_id);
  const old = target.saleId ? ctx.data.sales.find(s => s.id === target.saleId) : undefined;
  if (!item || (target.saleId && !old)) return missing();
  if (!quantity || quantity > item.quantity + (old?.quantity ?? 0)) return invalid('Check available stock and quantity.');
  if (!validDate(sale_date, ctx.today)) return invalid('Check the sale date.');
  if ((platform?.length ?? 0) > 80) return invalid('Shorten the platform name.');
  if ((total_price === null) === (unit_price === null)) return invalid('Clarify the price per unit or the total.');
  const otherExpenses = old?.otherExpenses ?? 0;
  const f = computeSale({ quantity, salePrice: total_price ?? unit_price!, priceMode: total_price === null ? 'per_unit' : 'total',
    unitCost: old?.unitCost ?? saleUnitCost(item, quantity), fees: fees ?? 0, shipping: shipping ?? 0, otherExpenses });
  return { id, kind: 'sale', ...target, name: item.name, sku: item.sku, fields: { ...fields, sale_date: sale_date ?? ctx.today },
    total: f.revenue, profit: f.netProfit, otherExpenses };
}

export function assumedZero(fields: Sell) {
  return (['fees', 'shipping'] as const).filter(cost => fields[cost] === null);
}

// Earlier drafts take priority for review only. Pending purchases and reductions
// to saved sales never create sellable stock. Recompute after every change.
export function stockWarnings(ctx: CalcContext, cards: Card[]) {
  const pending = new Map<string, number>();
  const warnings = [];
  for (const card of cards) {
    if (card.kind !== 'sale') continue;
    const { item_id, quantity } = card.fields;
    const saved = card.saleId ? ctx.data.sales.find(s => s.id === card.saleId) : undefined;
    const extra = quantity - (saved?.quantity ?? 0);
    if (extra <= 0) continue;
    const requested = (pending.get(item_id) ?? 0) + extra;
    pending.set(item_id, requested);
    const on_hand = ctx.data.items.find(i => i.id === item_id)?.quantity ?? 0;
    if (requested > on_hand) {
      warnings.push({ draft_id: card.id, item_id, requested, on_hand, over_by: requested - on_hand,
        message: 'These drafts need ' + requested + ' units but only ' + on_hand + ' are on hand. Reduce or discard a draft before review.' });
    }
  }
  return warnings;
}

function fromItem(item: Item): Line {
  return { name: item.name, quantity: item.quantity, unit_cost: item.unitCost, total_cost: null, category: item.category,
    purchase_date: item.purchaseDate, condition: item.condition, source: null };
}
function fromSale(s: Sale): Sell {
  return { item_id: s.itemId, quantity: s.quantity, total_price: s.priceMode === 'total' ? s.salePrice : null,
    unit_price: s.priceMode === 'per_unit' ? s.salePrice : null, fees: s.fees, shipping: s.shipping, platform: s.platform, sale_date: s.saleDate };
}

// A quantity correction preserves the original price basis. A new total replaces a unit
// price, and vice versa. No null field can blank a saved value.
function revise(ctx: CalcContext, base: Line | Sell, changes: Changes, target: Target, id: string) {
  const patch = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== null));
  if (!Object.keys(patch).length || Object.keys(patch).some(k => !Object.hasOwn(base, k))) return invalid('Specify changes for this record only.');
  if ('item_id' in base) {
    if (changes.total_price !== null) base = { ...base, unit_price: null };
    if (changes.unit_price !== null) base = { ...base, total_price: null };
    return sale(ctx, { ...base, ...patch }, target, id);
  }
  if (target.itemId && lotForItem(ctx.data, target.itemId) &&
      ['source', 'unit_cost', 'total_cost', 'purchase_date'].some(k => k in patch)) {
    return failure('not_allowed', 'Review shared lot details in the lot form.');
  }
  if (changes.total_cost !== null) base = { ...base, unit_cost: null };
  if (changes.unit_cost !== null) base = { ...base, total_cost: null };
  return purchase(ctx, { ...base, ...patch }, target, id);
}

export function stale(ctx: CalcContext, card: Card): boolean {
  if (card.itemId && !ctx.data.items.some(i => i.id === card.itemId && i.updatedAt === card.updatedAt)) return true;
  if (card.kind === 'purchase') return false;
  const old = ctx.data.sales.find(s => s.id === card.saleId);
  if (card.saleId && (!old || old.updatedAt !== card.updatedAt)) return true;
  const fresh = sale(ctx, card.fields, { saleId: card.saleId }, card.id);
  return 'error' in fresh || fresh.kind !== 'sale' || fresh.profit !== card.profit || fresh.sku !== card.sku || fresh.name !== card.name;
}

function change(ctx: CalcContext, cards: Card[], { target, changes }: Args<'propose_change'>) {
  const { id, kind } = target;
  if (kind === 'draft') {
    const card = cards.find(c => c.id === id);
    if (!card) return missing();
    const { itemId, saleId, updatedAt } = card;
    if ((itemId || saleId) && stale(ctx, card)) return invalid('The saved record changed. Look it up again.');
    return revise(ctx, card.fields, changes, { itemId, saleId, updatedAt }, id);
  }
  if (kind === 'item') {
    const item = ctx.data.items.find(i => i.id === id);
    return item ? revise(ctx, fromItem(item), changes, { itemId: id, updatedAt: item.updatedAt }, newId()) : missing();
  }
  const saved = ctx.data.sales.find(s => s.id === id);
  return saved ? revise(ctx, fromSale(saved), changes, { saleId: id, updatedAt: saved.updatedAt }, newId()) : missing();
}

function validMoney(fields: object) {
  return Object.entries(fields).every(([key, n]) => n === null ||
    !['unit_cost', 'total_cost', 'total_price', 'unit_price', 'shipping', 'fees'].includes(key) ||
    parseMoneyInput(String(n)) === n);
}

// All lines validate before any card changes. Nothing in this module can commit to the store.
export function propose(ctx: CalcContext, cards: Card[], call: Proposal) {
  const fields = call.name === 'propose_purchase' ? call.args.items :
    [call.name === 'propose_change' ? call.args.changes : call.args];
  if (!fields.every(validMoney)) return invalid('Check the amount in currency units.');
  const batch = call.name === 'propose_purchase' ? call.args.items.map(line =>
    purchase(ctx, { ...line, purchase_date: line.purchase_date ?? ctx.today }, {}, newId())) :
    [call.name === 'propose_sale' ? sale(ctx, call.args, {}, newId()) : change(ctx, cards, call.args)];
  const next = [...cards];
  const drafts = [];
  for (const card of batch) {
    if ('error' in card) return card;
    const index = next.findIndex(c => c.id === card.id);
    if (index === -1) next.push(card);
    else next[index] = card;
    drafts.push({ draft_id: card.id, kind: card.kind, unsaved: true, quantity: card.fields.quantity,
      name: card.kind === 'sale' ? card.name : card.item.name, total: amount(ctx, card.total),
      date: card.kind === 'sale' ? card.fields.sale_date : card.item.purchaseDate,
      assumed_zero: card.kind === 'sale' ? assumedZero(card.fields) : undefined,
      projected_profit: card.kind === 'sale' ? amount(ctx, card.profit) : undefined });
  }
  if (next.length > 100) return invalid('Review or discard outstanding cards first.');
  // Keep 100 proposals within the gateway's tool-output budget. IDs are in input order.
  if (drafts.length > 20) return { cards: next, drafts: drafts.map(({ draft_id }, index) => ({ draft_id, line: index + 1, unsaved: true })) };
  return { cards: next, drafts };
}
