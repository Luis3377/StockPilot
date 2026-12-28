import { recordedPurchaseDate } from '../../domain/actions';
import { computeSale, daysWithoutSale, inventoryTotals, itemCostValue, salesByItem, salesInRange, stockStatus, totalSales, type SalesTotals } from '../../domain/calc';
import { addDays, daysBetween, isValidISODate, periodRange, previousPeriodRange, type DateRange } from '../../domain/dates';
import { fromCents, toCents } from '../../domain/money';
import type { Item } from '../../domain/types';
import {
  expensesCalculation, inventoryCostCalculation, inventorySpendCalculation, inventoryWorthCalculation,
  itemRankingCalculation, profitCalculation, projectedProfitCalculation, revenueCalculation,
  slowMovingCalculation, type CalcContext, type Calculation,
} from '../../insights/calculations';
import { lowStockSection } from '../../insights/rules';
import { salesEnabled } from '../../lib/modes';
import {
  amount, basisOf, figureOf, head, itemActions, itemRow, list, page, percentOf, periodOf,
  type Result, type StockList, type Totals,
} from './results';
import type { Args, ToolCall } from './tools';

export { amount };
export const failure = (error: 'invalid' | 'not_allowed' | 'not_found', message: string) => ({ ok: false as const, error, message });
export const noSales = () => failure('not_allowed', 'Selling is turned off in this mode.');
export const missing = () => failure('not_found', 'Check the record ID. Look it up again.');

type Period = Args<'rank_items'>['period'];
function dates(p: Period, today: string): DateRange | null {
  if ('preset' in p) return periodRange(p.preset === 'last_30_days' ? 'last_30' : p.preset, today);
  if (!isValidISODate(p.from) || !isValidISODate(p.to) || p.from > p.to || p.to > today) return null;
  return { start: p.from, end: p.to, label: p.from + ' – ' + p.to };
}
/**
 * The comparable period just before, as the dashboard compares (previousPeriodRange): this month
 * with the same days last month, this year with the same days last year, the last 30 days with the
 * 30 before. A range of dates is compared with the same number of days just before it.
 */
function priorDates(p: Period, range: DateRange, today: string): DateRange | null {
  if ('preset' in p) {
    const prior = previousPeriodRange(p.preset === 'last_30_days' ? 'last_30' : p.preset, today);
    // The dashboard's label reads "the same days last month" even when the period is last month.
    return prior && p.preset === 'last_month' ? { ...prior, label: 'the same days the month before' } : prior;
  }
  const span = daysBetween(range.start!, range.end!) + 1;
  return { start: addDays(range.start!, -span), end: addDays(range.start!, -1), label: `the previous ${span} days` };
}

const realized = { profit: profitCalculation, revenue: revenueCalculation, expenses: expensesCalculation };
const inventory = { inventory_cost: inventoryCostCalculation, inventory_worth: inventoryWorthCalculation,
  projected_profit: projectedProfitCalculation, spend: inventorySpendCalculation };

function figure(ctx: CalcContext, c: Calculation, period: string | DateRange) {
  return { label: c.title, period, basis: basisOf(c),
    value: c.value === null ? null : amount(ctx, c.value),
    breakdown: c.lines.map(l => ({ label: l.label, basis: l.basis ?? c.basis, operation: l.op, amount: amount(ctx, l.negative ? -l.amount : l.amount) })),
    warnings: c.warnings.slice(0, 4) };
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/['‘’ʼ]/g, '');
function words(s: string) {
  return (s.match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) ?? []).map(word => {
    if (/\ds$/.test(word)) return word.slice(0, -1);
    if (!/^[a-z]{3,}s$/.test(word) || /(ss|us|is)$/.test(word)) return word;
    if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + 'y';
    if (/(sh|ch|ss|x|z)es$/.test(word)) return word.slice(0, -2);
    return word.slice(0, -1);
  });
}

function findItems(items: Item[], query: string) {
  const raw = query.trim().toLowerCase();
  if (raw === '*') return items;
  const term = fold(raw).replace(/^how many\s+/, '').replace(/\s+do (i|we) have\??$/, '').trim();
  const tokens = words(term);
  if (!tokens.length) return [];
  // Compare whole words (including decimals) before trying to join spaces.
  // A partial word hit or overlap between fields is never counted as inventory.
  const joined = tokens.join('');
  const matches = (field: string) => {
    const parts = words(fold(field));
    if (tokens.every(t => parts.includes(t))) return true;
    return parts.some((part, index) => {
      let sequence = part;
      while (sequence.length < joined.length && ++index < parts.length) sequence += parts[index];
      return sequence === joined;
    });
  };
  const results = items.filter(i => i.sku.toLowerCase().includes(raw) || matches(i.name) || matches(i.category));
  const exact = (i: Item) => Number(i.sku.toLowerCase() === raw);
  return results.sort((a, b) => exact(b) - exact(a));
}

function suggest(items: Item[], query: string) {
  const tokens = new Set(words(fold(query)).filter(t => t.length > 1));
  const categories = [...new Set(items.map(i => i.category).filter(Boolean))];
  const ranked = items.map(i => {
    const name = words(fold(i.name)), category = words(fold(i.category));
    let score = 0;
    for (const t of tokens) {
      if (name.includes(t)) score += 3;
      if (category.includes(t)) score++;
    }
    return { i, score };
  }).filter(r => r.score).sort((a, b) => b.score - a.score);
  return {
    retry_hint: 'No exact matches. Suggestions are not counted. Try another name, SKU or category, or ask before drafting.',
    categories: categories.slice(0, 40), categories_truncated: categories.length > 40,
    suggestions: ranked.slice(0, 5).map(({ i }) => ({ name: i.name, category: i.category, counted: false })),
  };
}

export function brief(item: Item) {
  return { item_id: item.id, name: item.name, sku: item.sku, quantity: item.quantity, status: stockStatus(item) };
}
const invalidPeriod = () => failure('invalid', 'Supply a valid period ending no later than today.');
export type ReadCall = Exclude<ToolCall, { name: `propose_${string}` } | { name: 'pick_from_list' }>;
type Failure = ReturnType<typeof failure>;
/** What the model is sent, and the result the screen draws from the same values (none for a failure). */
export type Lookup = { output: Failure; result?: undefined } | { output: Record<string, unknown>; result: Result };

const STATUS_TITLES = { all: 'All stock', in_stock: 'In stock', low: 'Low stock', out: 'Out of stock' } as const;
const byName = (a: Item, b: Item) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

function stockList(ctx: CalcContext, matches: Item[], filter: StockList['filter'], title: string): StockList {
  const totals = inventoryTotals(matches);
  return { ...head(ctx, 'stock_list', title, [], [page('inventory')]), basis: 'recorded', filter,
    itemsInStock: totals.itemsInStock, unitsInStock: totals.unitsInStock,
    ...list(matches.map((item, i) => ({ ...itemRow(ctx, item, i + 1), alertLevel: item.lowStockThreshold,
      unitCost: amount(ctx, item.unitCost), onHandCost: amount(ctx, itemCostValue(item)) }))) };
}

function totalsOf(ctx: CalcContext, t: SalesTotals): Totals {
  const money = (n: number) => amount(ctx, n);
  return { salesCount: t.salesCount, unitsSold: t.unitsSold, revenue: money(t.revenue), costOfGoods: money(t.costOfGoods),
    grossProfit: money(fromCents(toCents(t.revenue) - toCents(t.costOfGoods))), fees: money(t.fees), shipping: money(t.shipping),
    otherExpenses: money(t.otherExpenses), totalExpenses: money(t.totalExpenses), profit: money(t.netProfit), margin: percentOf(t.margin) };
}
/** The model's view of the same totals, in the words the other tools use. */
function totalsOut(t: Totals) {
  return { sales: t.salesCount, units_sold: t.unitsSold, revenue: t.revenue, cost_of_goods_sold: t.costOfGoods,
    gross_profit: t.grossProfit, marketplace_fees: t.fees, shipping_paid: t.shipping, other_expenses: t.otherExpenses,
    total_selling_expenses: t.totalExpenses, realized_profit: t.profit, margin: t.margin?.formatted ?? null };
}
const minus = (ctx: CalcContext, a: { cents: number }, b: { cents: number }) => amount(ctx, fromCents(a.cents - b.cents));

// Explicit projections only. Never serialize source records, notes, photos, locations or order numbers.
export function read(ctx: CalcContext, call: ReadCall) {
  return lookup(ctx, call).output;
}

export function lookup(ctx: CalcContext, call: ReadCall): Lookup {
  const { data: { items, sales }, settings, today } = ctx;
  const selling = salesEnabled(settings);
  const money = (n: number) => amount(ctx, n);
  const limit = 'limit' in call.args ? call.args.limit ?? 10 : 10;
  const current = { as_of: today, basis: 'recorded' };
  const fail = (f: Failure): Lookup => ({ output: f });
  switch (call.name) {
    case 'find_items': {
      const matches = findItems(items, call.args.query);
      // Give the model exact counts across the whole result even when only a few rows fit.
      const totals = inventoryTotals(matches);
      const all = call.args.query.trim() === '*';
      return {
        output: { ...current, count: totals.totalItems, items_in_stock: totals.itemsInStock, units_in_stock: totals.unitsInStock,
          ...(matches.length ? {} : suggest(items, call.args.query)),
          truncated: matches.length > limit, items: matches.slice(0, limit).map(i => ({ ...brief(i), category: i.category })) },
        result: stockList(ctx, matches, { status: 'all', query: all ? null : call.args.query.trim() }, all ? 'All stock' : 'Search results'),
      };
    }
    case 'stock_list': {
      const { status } = call.args;
      const below = (i: Item) => i.quantity - (i.lowStockThreshold ?? 0);
      const matches = items.filter(i => status === 'all' || stockStatus(i) === status)
        .sort(status === 'low' ? (a, b) => below(a) - below(b) || byName(a, b) : byName);
      const totals = inventoryTotals(matches);
      return {
        output: { ...current, status, count: matches.length, items_in_stock: totals.itemsInStock, units_in_stock: totals.unitsInStock,
          truncated: matches.length > limit,
          items: matches.slice(0, limit).map(i => ({ ...brief(i), category: i.category, alert_level: i.lowStockThreshold })) },
        result: stockList(ctx, matches, { status, query: null }, STATUS_TITLES[status]),
      };
    }
    case 'get_item': {
      const item = items.find(i => i.id === call.args.item_id);
      if (!item) return fail(missing());
      const recent = selling ? sales.filter(s => s.itemId === item.id).sort((a, b) => b.saleDate.localeCompare(a.saleDate)).slice(0, 5) : [];
      const days = selling ? daysWithoutSale(item, sales, today) : undefined;
      const purchaseDate = recordedPurchaseDate(ctx.data, item);
      const sold = recent.map(s => ({ s, f: computeSale(s) }));
      return {
        output: { ...current, ...brief(item), category: item.category, condition: item.condition,
          purchase_date: purchaseDate, unit_cost: money(item.unitCost), on_hand_cost: money(itemCostValue(item)),
          asking_price: item.askingPrice === null ? null : money(item.askingPrice),
          estimated_value: item.estimatedValue === null ? null : money(item.estimatedValue),
          days_without_sale: days,
          recent_sales: sold.map(({ s, f }) => ({ sale_id: s.id, date: s.saleDate, quantity: s.quantity, platform: s.platform,
            revenue: money(f.revenue), realized_profit: money(f.netProfit) })) },
        result: { ...head(ctx, 'item', item.name, [], itemActions(ctx, item)), basis: 'recorded',
          item: { ...itemRow(ctx, item, 1), condition: item.condition, purchaseDate, unitCost: money(item.unitCost),
            onHandCost: money(itemCostValue(item)), askingPrice: item.askingPrice === null ? null : money(item.askingPrice),
            estimatedValue: item.estimatedValue === null ? null : money(item.estimatedValue), daysWithoutSale: days ?? null },
          recentSales: sold.map(({ s, f }, i) => ({ position: i + 1, saleId: s.id, date: s.saleDate, quantity: s.quantity,
            platform: s.platform, revenue: money(f.revenue), profit: money(f.netProfit), actions: [{ type: 'open_sale', saleId: s.id }] })) },
      };
    }
    case 'get_figures': {
      const { metric, period } = call.args;
      if (!selling && (metric in realized || metric === 'projected_profit')) return fail(noSales());
      if (metric === 'profit' || metric === 'revenue' || metric === 'expenses') {
        const range = period && dates(period, today);
        if (!range) return fail(invalidPeriod());
        const c = realized[metric](ctx, salesInRange(sales, range), range);
        return { output: figure(ctx, c, range),
          result: { ...head(ctx, 'figure', c.title, c.warnings, [page('sales')]), basis: 'realized', period: periodOf(range), figure: figureOf(ctx, c, periodOf(range)) } };
      }
      if (period) return fail(failure('invalid', 'Historical snapshots unavailable. Use null for current inventory or all-time spend.'));
      const c = inventory[metric](ctx);
      const span = metric === 'spend' ? periodOf({ start: null, end: null, label: 'all time' }) : null;
      return { output: figure(ctx, c, span ? 'all time' : 'as of ' + today),
        result: { ...head(ctx, 'figure', c.title, c.warnings, [page('inventory')]), basis: basisOf(c), period: span, figure: figureOf(ctx, c, span) } };
    }
    case 'profit_summary': {
      if (!selling) return fail(noSales());
      const range = dates(call.args.period, today);
      if (!range) return fail(invalidPeriod());
      const prior = priorDates(call.args.period, range, today);
      const inRange = salesInRange(sales, range);
      // The same calculation as get_figures profit, so its warnings and figures match it exactly.
      const calc = profitCalculation(ctx, inRange, range);
      const now = totalsOf(ctx, totalSales(inRange));
      const before = prior ? totalsOf(ctx, totalSales(salesInRange(sales, prior))) : null;
      const change = before ? { revenue: minus(ctx, now.revenue, before.revenue), profit: minus(ctx, now.profit, before.profit) } : null;
      return {
        output: { period: range, basis: 'realized', ...totalsOut(now),
          prior: prior && before ? { period: prior, ...totalsOut(before) } : null,
          change_from_prior: change && { revenue: change.revenue, realized_profit: change.profit },
          warnings: calc.warnings.slice(0, 4) },
        result: { ...head(ctx, 'profit_summary', `Sales and profit ${range.label}`, calc.warnings, [page('sales'), page('insights')]),
          basis: 'realized', period: periodOf(range), prior: prior && periodOf(prior), current: now, previous: before, change },
      };
    }
    case 'compare_periods': {
      if (!selling) return fail(noSales());
      const a = dates(call.args.a, today), b = dates(call.args.b, today);
      if (!a || !b) return fail(invalidPeriod());
      // changeCalculation assumes adjacent calendar months and profit. Compare the same
      // domain calculations directly so arbitrary ranges, expenses and revenue also work.
      const calculate = (r: DateRange) => realized[call.args.metric](ctx, salesInRange(sales, r), r);
      const first = calculate(a), second = calculate(b);
      const diff = money(fromCents(toCents(first.value!) - toCents(second.value!)));
      return {
        output: { a: figure(ctx, first, a), b: figure(ctx, second, b), a_minus_b: diff },
        result: { ...head(ctx, 'comparison', `${first.title}: ${a.label} and ${b.label}`, [...new Set([...first.warnings, ...second.warnings])], [page('insights')]),
          basis: 'realized', metric: call.args.metric, a: figureOf(ctx, first, periodOf(a)), b: figureOf(ctx, second, periodOf(b)), difference: diff },
      };
    }
    case 'rank_items': {
      if (!selling) return fail(noSales());
      const range = dates(call.args.period, today);
      if (!range) return fail(invalidPeriod());
      const inRange = salesInRange(sales, range);
      const ranked = itemRankingCalculation(ctx, inRange, range, call.args.by);
      const groups = new Map(salesByItem(inRange).map(g => [g.key, g]));
      const byId = new Map(items.map(i => [i.id, i]));
      const t = totalSales(inRange);
      return {
        output: { period: range, basis: 'realized', label: ranked.title, count: ranked.records.length,
          items: ranked.records.slice(0, limit).map(r => ({ item_id: r.id, name: r.label, detail: r.detail,
            units: r.parts.units, revenue: money(r.parts.revenue), profit: money(r.parts.profit) })) },
        result: { ...head(ctx, 'ranking', ranked.title, ranked.warnings, [page('insights')]), basis: 'realized', by: call.args.by,
          period: periodOf(range), allItems: { revenue: money(t.revenue), profit: money(t.netProfit) },
          ...list(ranked.records.map((r, i) => {
            const g = groups.get(r.id)!, item = byId.get(r.id);
            return { position: i + 1, itemId: r.id, name: r.label, exists: !!item, salesCount: g.salesCount, units: g.unitsSold,
              revenue: money(g.revenue), profit: money(g.netProfit), margin: percentOf(g.margin), actions: itemActions(ctx, item) };
          })) },
      };
    }
    case 'slow_movers': {
      if (!selling) return fail(noSales());
      const days = call.args.min_days ?? settings.slowMovingDays;
      const slow = slowMovingCalculation({ ...ctx, settings: { ...settings, slowMovingDays: days } });
      const byId = new Map(items.map(i => [i.id, i]));
      const rows = slow.records.map(r => ({ item: byId.get(r.id)!, cost: money(r.parts.cost) }));
      return {
        output: { ...current, min_days: days, count: slow.records.length, total_cost: money(slow.value!),
          items: rows.slice(0, limit).map(({ item, cost }) => ({ ...brief(item), days_without_sale: daysWithoutSale(item, sales, today), cost })) },
        result: { ...head(ctx, 'slow_stock', slow.title, slow.warnings, [page('inventory')]), basis: 'recorded', minDays: days,
          totalCost: money(slow.value!),
          ...list(rows.map(({ item, cost }, i) => ({ ...itemRow(ctx, item, i + 1), daysWithoutSale: daysWithoutSale(item, sales, today), cost }))) },
      };
    }
    case 'restock_candidates': {
      const alerts = lowStockSection(items);
      const pace = salesByItem(salesInRange(sales, periodRange('last_30', today)));
      const sold = (item: Item) => selling ? (pace.find(p => p.key === item.id)?.unitsSold ?? 0) : undefined;
      return {
        output: { ...current, summary: alerts.insufficient ?? alerts.summary, count: alerts.findings.length,
          order: 'Restock in priority order: out of stock first, then the furthest below its alert level. Sales pace is for context only.',
          items: alerts.findings.slice(0, limit).map(({ item }, i) => ({ priority: i + 1, ...brief(item), alert_level: item.lowStockThreshold,
            units_sold_last_30_days: sold(item) })) },
        result: { ...head(ctx, 'restock', 'Restock first', [], [page('inventory')]), basis: 'recorded', summary: alerts.insufficient ?? alerts.summary,
          ...list(alerts.findings.map(({ item }, i) => ({ ...itemRow(ctx, item, i + 1), priority: i + 1, alertLevel: item.lowStockThreshold,
            unitsSoldLast30Days: sold(item) ?? null }))) },
      };
    }
  }
}
