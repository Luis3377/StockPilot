// Ask results, version 1: what the screen draws for each local lookup.
//
// Built in this browser from StockPilot's own calculations and record IDs, in the same step that
// answers the tool call, so the screen shows exactly the figures the assistant was given. Nothing
// here comes from model text: the only model input is the tool's checked arguments (which lookup,
// which period, how many rows). Drawing a result costs no API call.
//
// No store, browser or Worker imports: the page, the voice call and the tests share it.

import { stockStatus, type StockStatus } from '../../domain/calc';
import type { DateRange } from '../../domain/dates';
import { newId } from '../../domain/ids';
import { formatMoney, formatPercent, toCents } from '../../domain/money';
import type { Item } from '../../domain/types';
import type { CalcContext, Calculation } from '../../insights/calculations';
import { salesEnabled } from '../../lib/modes';

export const RESULTS_VERSION = 1;
/** Rows a list result holds for the screen, and the positions "the second one" can name. The model sees fewer. */
export const SCREEN_ROWS = 50;
/** Lists remembered for "the second one", most recent last. */
export const REMEMBERED_LISTS = 6;

export type Money = { cents: number; formatted: string };
/** A percentage to one decimal place, as StockPilot shows it, or null when it can't be worked out (no revenue). */
export type Percent = { value: number; formatted: string };
/** The dates a figure covers. start and end are null only for "all time". */
export type Period = { start: string | null; end: string | null; label: string };
/** realized: from completed sales in a period. projected: uses asking prices or estimates. recorded: the records as of today. */
export type Basis = 'realized' | 'projected' | 'recorded';

/**
 * What a card or row can do on this device, with no API call. The page maps each to the screen or
 * dialog that already does it; every save still goes through that form.
 * - open_item: the item's page (/inventory/:id)
 * - edit_item: the item form (dialogs.editItem)
 * - record_sale: the sale form for this item (dialogs.recordSale), offered only while selling is on and some are left
 * - restock: the stock form in restock mode (dialogs.stock(itemId, 'restock')), offered when low or out
 * - open_sale: the sale form for this sale (dialogs.editSale); a closed month still refuses the save
 * - open_page: a StockPilot screen
 */
export type Action =
  | { type: 'open_item'; itemId: string }
  | { type: 'edit_item'; itemId: string }
  | { type: 'record_sale'; itemId: string }
  | { type: 'restock'; itemId: string }
  | { type: 'open_sale'; saleId: string }
  | { type: 'open_page'; page: 'inventory' | 'sales' | 'insights' };

export type Line = { key: string; label: string; operation: '+' | '-' | '=' | 'sub' | 'info'; amount: Money; estimate: boolean };
/** One calculation, as Insights shows it: the headline figure and the lines it's built from. */
export type Figure = { label: string; period: Period | null; basis: Basis; value: Money | null; lines: Line[]; warnings: string[] };

type Head<K extends string> = {
  version: typeof RESULTS_VERSION;
  /** Unique on this device. A list's id is what "the second one" refers back to. */
  id: string;
  kind: K;
  /** StockPilot's own label for the result, never model text. */
  title: string;
  asOf: string;
  currency: string;
  /** The calculations' own warnings (possible duplicates, missing costs, refunds…), to show with the figures. */
  warnings: string[];
  actions: Action[];
};
/** A list: `total` rows matched, the first SCREEN_ROWS are in `rows`, in the order the tool gave them. */
type List<R> = { total: number; rows: R[]; truncated: boolean };
/** position is 1-based and is what "the second one" names. */
type Row = { position: number; actions: Action[] };

export type ItemRow = Row & { itemId: string; name: string; sku: string; category: string; quantity: number; status: StockStatus };
export type StockRow = ItemRow & { alertLevel: number | null; unitCost: Money; onHandCost: Money };
export type RankingRow = Row & {
  itemId: string;
  name: string;
  /** false when the item has since been deleted: its sales still count, but it has no actions. */
  exists: boolean;
  salesCount: number;
  units: number;
  revenue: Money;
  profit: Money;
  margin: Percent | null;
};
export type SlowRow = ItemRow & { daysWithoutSale: number | null; cost: Money };
export type RestockRow = ItemRow & { priority: number; alertLevel: number | null; unitsSoldLast30Days: number | null };
export type SaleRow = Row & { saleId: string; date: string; quantity: number; platform: string; revenue: Money; profit: Money };

export type Totals = {
  salesCount: number;
  unitsSold: number;
  revenue: Money;
  costOfGoods: Money;
  grossProfit: Money;
  fees: Money;
  shipping: Money;
  otherExpenses: Money;
  totalExpenses: Money;
  profit: Money;
  margin: Percent | null;
};

export type ProfitSummary = Head<'profit_summary'> & {
  basis: 'realized';
  period: Period;
  /** The comparable period just before, as the dashboard compares (month to date with the same days last month). */
  prior: Period | null;
  current: Totals;
  previous: Totals | null;
  /** current minus previous, to the cent. */
  change: { revenue: Money; profit: Money } | null;
};
export type Comparison = Head<'comparison'> & {
  basis: 'realized';
  metric: 'profit' | 'revenue' | 'expenses';
  a: Figure;
  b: Figure;
  /** a minus b, to the cent. */
  difference: Money;
};
export type FigureResult = Head<'figure'> & { basis: Basis; period: Period | null; figure: Figure };
export type Ranking = Head<'ranking'> & List<RankingRow> & {
  basis: 'realized';
  by: 'profit' | 'revenue' | 'units' | 'margin';
  period: Period;
  allItems: { revenue: Money; profit: Money };
};
export type StockList = Head<'stock_list'> & List<StockRow> & {
  basis: 'recorded';
  /** query: the search words, as the model passed them (checked: at most 120 characters, no control characters). Show it as typed text, never as markup. */
  filter: { status: 'all' | 'in_stock' | 'low' | 'out'; query: string | null };
  itemsInStock: number;
  unitsInStock: number;
};
export type SlowStock = Head<'slow_stock'> & List<SlowRow> & { basis: 'recorded'; minDays: number; totalCost: Money };
export type Restock = Head<'restock'> & List<RestockRow> & { basis: 'recorded'; summary: string };
export type ItemResult = Head<'item'> & {
  basis: 'recorded';
  item: ItemRow & {
    condition: string;
    purchaseDate: string | null;
    unitCost: Money;
    onHandCost: Money;
    askingPrice: Money | null;
    estimatedValue: Money | null;
    daysWithoutSale: number | null;
  };
  /** The item's latest sales, newest first (at most 5); empty while selling is off. */
  recentSales: SaleRow[];
};

export type Result = ProfitSummary | Comparison | FigureResult | Ranking | StockList | SlowStock | Restock | ItemResult;
export type ListResult = Ranking | StockList | SlowStock | Restock;
export type ListKind = ListResult['kind'];
export const LIST_KINDS = ['stock_list', 'ranking', 'slow_stock', 'restock'] as const satisfies readonly ListKind[];

export function isList(r: Result): r is ListResult {
  return (LIST_KINDS as readonly string[]).includes(r.kind);
}

// ---- Builders: called by read.ts with the values it has just computed -------------------------

export function amount(ctx: CalcContext, n: number): Money {
  return { cents: toCents(n), formatted: formatMoney(n, ctx.settings.currency) };
}
export function percentOf(value: number | null): Percent | null {
  return value === null || !Number.isFinite(value) ? null : { value: Number(value.toFixed(1)), formatted: formatPercent(value, 1) };
}
export const periodOf = (r: Pick<DateRange, 'start' | 'end' | 'label'>): Period => ({ start: r.start, end: r.end, label: r.label });

export function head<K extends Result['kind']>(ctx: CalcContext, kind: K, title: string, warnings: string[] = [], actions: Action[] = []): Head<K> {
  return { version: RESULTS_VERSION, id: newId(), kind, title, asOf: ctx.today, currency: ctx.settings.currency, warnings, actions };
}

export function list<R extends Row>(rows: R[], total = rows.length): List<R> {
  const shown = rows.slice(0, SCREEN_ROWS);
  return { total, rows: shown, truncated: total > shown.length };
}

export const page = (p: 'inventory' | 'sales' | 'insights'): Action => ({ type: 'open_page', page: p });

/** The actions that apply to an item now. None for an item that no longer exists. */
export function itemActions(ctx: CalcContext, item: Item | undefined): Action[] {
  if (!item) return [];
  const actions: Action[] = [{ type: 'open_item', itemId: item.id }, { type: 'edit_item', itemId: item.id }];
  if (salesEnabled(ctx.settings) && item.quantity > 0) actions.push({ type: 'record_sale', itemId: item.id });
  if (stockStatus(item) !== 'in_stock') actions.push({ type: 'restock', itemId: item.id });
  return actions;
}

export function itemRow(ctx: CalcContext, item: Item, position: number): ItemRow {
  return { position, itemId: item.id, name: item.name, sku: item.sku, category: item.category,
    quantity: item.quantity, status: stockStatus(item), actions: itemActions(ctx, item) };
}

export function figureOf(ctx: CalcContext, c: Calculation, period: Period | null): Figure {
  return {
    label: c.title,
    period,
    basis: basisOf(c),
    value: c.value === null ? null : amount(ctx, c.value),
    lines: c.lines.map(l => ({ key: l.key, label: l.label, operation: l.op, estimate: (l.basis ?? c.basis) === 'estimate',
      amount: amount(ctx, l.negative ? -l.amount : l.amount) })),
    warnings: c.warnings,
  };
}
export function basisOf(c: Calculation): Basis {
  return c.period ? 'realized' : c.basis === 'estimate' ? 'projected' : 'recorded';
}

// ---- "The second one": the lists on screen, shared by voice and text ---------------------------

/**
 * A list as it was shown: record IDs by position, frozen when it was drawn, so "the second one"
 * means the row the person saw even if the records have changed since. `turn` groups lists shown
 * in answer to one question.
 */
export type ShownList = { resultId: string; kind: ListKind; title: string; turn: string; total: number; ids: string[] };

export function remember(shown: readonly ShownList[], r: ListResult, turn: string): ShownList[] {
  const entry: ShownList = { resultId: r.id, kind: r.kind, title: r.title, turn, total: r.total, ids: r.rows.map(row => row.itemId) };
  return [...shown, entry].slice(-REMEMBERED_LISTS);
}

export type Picked =
  | { ok: true; list: ShownList; position: number; itemId: string }
  | { ok: false; reason: 'no_list' | 'which_list' | 'past_end' | 'not_on_screen'; message: string; lists?: { kind: ListKind; title: string }[] };

/**
 * Resolves a position in the last list on screen (or the last list of `kind`). Never guesses: when
 * two different lists were shown for the same question, it says so and the assistant asks.
 */
export function pickFrom(shown: readonly ShownList[], position: number | 'last', kind: ListKind | null): Picked {
  const candidates = kind ? shown.filter(l => l.kind === kind) : shown;
  const latest = candidates.at(-1);
  if (!latest) return { ok: false, reason: 'no_list', message: kind
    ? 'No list of that kind is on screen in this conversation. Ask which item they mean.'
    : 'No list is on screen in this conversation yet. Ask which item they mean.' };
  if (!kind) {
    const same = shown.filter(l => l.turn === latest.turn && l.kind !== latest.kind);
    if (same.length) {
      const lists = [...same, latest].map(l => ({ kind: l.kind, title: l.title }));
      return { ok: false, reason: 'which_list', lists,
        message: `${lists.length} lists were shown for that question. Ask which list they mean, then pass its kind as list.` };
    }
  }
  const index = position === 'last' ? latest.ids.length : position;
  if (index < 1 || index > latest.ids.length) {
    return index > latest.ids.length && index <= latest.total
      ? { ok: false, reason: 'not_on_screen', message: `Only the first ${latest.ids.length} of ${latest.total} in "${latest.title}" are on screen. Ask them to name the item.` }
      : { ok: false, reason: 'past_end', message: `"${latest.title}" ${latest.total === 0 ? 'is empty' : latest.total === 1 ? 'has 1 item' : `has ${latest.total} items`}. Ask which one they mean.` };
  }
  return { ok: true, list: latest, position: index, itemId: latest.ids[index - 1] };
}
