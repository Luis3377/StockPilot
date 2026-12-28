import { recordedPurchaseDate } from '../../domain/actions';
import { computeSale, daysWithoutSale, inventoryTotals, itemCostValue, salesByItem, salesInRange, stockStatus } from '../../domain/calc';
import { isValidISODate, periodRange, type DateRange } from '../../domain/dates';
import { formatMoney, fromCents, toCents } from '../../domain/money';
import type { Item } from '../../domain/types';
import {
  expensesCalculation, inventoryCostCalculation, inventorySpendCalculation, inventoryWorthCalculation,
  itemRankingCalculation, profitCalculation, projectedProfitCalculation, revenueCalculation,
  slowMovingCalculation, type CalcContext, type Calculation,
} from '../../insights/calculations';
import { lowStockSection } from '../../insights/rules';
import { salesEnabled } from '../../lib/modes';
import type { Args, ToolCall } from './tools';

export const failure = (error: 'invalid' | 'not_allowed' | 'not_found', message: string) => ({ ok: false as const, error, message });
export const noSales = () => failure('not_allowed', 'Selling is turned off in this mode.');
export const missing = () => failure('not_found', 'Check the record ID. Look it up again.');
export function amount(ctx: CalcContext, n: number) {
  return { cents: toCents(n), formatted: formatMoney(n, ctx.settings.currency) };
}

type Period = Args<'rank_items'>['period'];
function dates(p: Period, today: string): DateRange | null {
  if ('preset' in p) return periodRange(p.preset === 'last_30_days' ? 'last_30' : p.preset, today);
  if (!isValidISODate(p.from) || !isValidISODate(p.to) || p.from > p.to || p.to > today) return null;
  return { start: p.from, end: p.to, label: p.from + ' – ' + p.to };
}

const realized = { profit: profitCalculation, revenue: revenueCalculation, expenses: expensesCalculation };
const inventory = { inventory_cost: inventoryCostCalculation, inventory_worth: inventoryWorthCalculation,
  projected_profit: projectedProfitCalculation, spend: inventorySpendCalculation };

function figure(ctx: CalcContext, c: Calculation, period: string | DateRange) {
  return { label: c.title, period, basis: c.period ? 'realized' : c.basis === 'estimate' ? 'projected' : 'recorded',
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

function brief(item: Item) {
  return { item_id: item.id, name: item.name, sku: item.sku, quantity: item.quantity, status: stockStatus(item) };
}
const invalidPeriod = () => failure('invalid', 'Supply a valid period ending no later than today.');
export type ReadCall = Exclude<ToolCall, { name: `propose_${string}` }>;

// Explicit projections only. Never serialize source records, notes, photos, locations or order numbers.
export function read(ctx: CalcContext, call: ReadCall) {
  const { data: { items, sales }, settings, today } = ctx;
  const selling = salesEnabled(settings);
  const money = (n: number) => amount(ctx, n);
  const limit = 'limit' in call.args ? call.args.limit ?? 10 : 10;
  const current = { as_of: today, basis: 'recorded' };
  switch (call.name) {
    case 'find_items': {
      const matches = findItems(items, call.args.query);
      // Give the model exact counts across the whole result even when only a few rows fit.
      const totals = inventoryTotals(matches);
      return { ...current, count: totals.totalItems, items_in_stock: totals.itemsInStock, units_in_stock: totals.unitsInStock,
        ...(matches.length ? {} : suggest(items, call.args.query)),
        truncated: matches.length > limit, items: matches.slice(0, limit).map(i => ({ ...brief(i), category: i.category })) };
    }
    case 'get_item': {
      const item = items.find(i => i.id === call.args.item_id);
      if (!item) return missing();
      const recent = selling ? sales.filter(s => s.itemId === item.id).sort((a, b) => b.saleDate.localeCompare(a.saleDate)).slice(0, 5) : [];
      return { ...current, ...brief(item), category: item.category, condition: item.condition,
        purchase_date: recordedPurchaseDate(ctx.data, item), unit_cost: money(item.unitCost), on_hand_cost: money(itemCostValue(item)),
        asking_price: item.askingPrice === null ? null : money(item.askingPrice),
        estimated_value: item.estimatedValue === null ? null : money(item.estimatedValue),
        days_without_sale: selling ? daysWithoutSale(item, sales, today) : undefined,
        recent_sales: recent.map(s => {
          const f = computeSale(s);
          return { sale_id: s.id, date: s.saleDate, quantity: s.quantity, platform: s.platform,
            revenue: money(f.revenue), realized_profit: money(f.netProfit) };
        }) };
    }
    case 'get_figures': {
      const { metric, period } = call.args;
      if (!selling && (metric in realized || metric === 'projected_profit')) return noSales();
      if (metric === 'profit' || metric === 'revenue' || metric === 'expenses') {
        const range = period && dates(period, today);
        if (!range) return invalidPeriod();
        return figure(ctx, realized[metric](ctx, salesInRange(sales, range), range), range);
      }
      if (period) return failure('invalid', 'Historical snapshots unavailable. Use null for current inventory or all-time spend.');
      return figure(ctx, inventory[metric](ctx), metric === 'spend' ? 'all time' : 'as of ' + today);
    }
    case 'compare_periods': {
      if (!selling) return noSales();
      const a = dates(call.args.a, today), b = dates(call.args.b, today);
      if (!a || !b) return invalidPeriod();
      // changeCalculation assumes adjacent calendar months and profit. Compare the same
      // domain calculations directly so arbitrary ranges, expenses and revenue also work.
      const calculate = (r: DateRange) => realized[call.args.metric](ctx, salesInRange(sales, r), r);
      const first = calculate(a), second = calculate(b);
      return { a: figure(ctx, first, a), b: figure(ctx, second, b),
        a_minus_b: money(fromCents(toCents(first.value!) - toCents(second.value!))) };
    }
    case 'rank_items': {
      if (!selling) return noSales();
      const range = dates(call.args.period, today);
      if (!range) return invalidPeriod();
      const ranked = itemRankingCalculation(ctx, salesInRange(sales, range), range, call.args.by);
      return { period: range, basis: 'realized', label: ranked.title, count: ranked.records.length,
        items: ranked.records.slice(0, limit).map(r => ({ item_id: r.id, name: r.label, detail: r.detail,
          units: r.parts.units, revenue: money(r.parts.revenue), profit: money(r.parts.profit) })) };
    }
    case 'slow_movers': {
      if (!selling) return noSales();
      const days = call.args.min_days ?? settings.slowMovingDays;
      const slow = slowMovingCalculation({ ...ctx, settings: { ...settings, slowMovingDays: days } });
      const byId = new Map(items.map(i => [i.id, i]));
      return { ...current, min_days: days, count: slow.records.length, total_cost: money(slow.value!),
        items: slow.records.slice(0, limit).map(r => {
          const item = byId.get(r.id)!;
          return { ...brief(item), days_without_sale: daysWithoutSale(item, sales, today), cost: money(r.parts.cost) };
        }) };
    }
    case 'restock_candidates': {
      const alerts = lowStockSection(items);
      const pace = salesByItem(salesInRange(sales, periodRange('last_30', today)));
      return { ...current, summary: alerts.insufficient ?? alerts.summary, count: alerts.findings.length,
        order: 'Restock in priority order: out of stock first, then the furthest below its alert level. Sales pace is for context only.',
        items: alerts.findings.slice(0, limit).map(({ item }, i) => ({ priority: i + 1, ...brief(item), alert_level: item.lowStockThreshold,
          units_sold_last_30_days: selling ? (pace.find(p => p.key === item.id)?.unitsSold ?? 0) : undefined })) };
    }
  }
}
