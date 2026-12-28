import { describe, expect, it } from 'vitest';
import { buildDemoData } from '../../data/demo';
import { recordSale } from '../../domain/actions';
import { clock, withItem } from '../../domain/testUtils';
import { defaultSettings, type AppData } from '../../domain/types';
import { calcContext } from '../../insights/calculations';
import { RESULTS_VERSION, SCREEN_ROWS, type ProfitSummary, type Result, type StockList } from './results';
import { ToolSession } from './session';
import { tools } from './tools';

const today = '2026-12-27';
const thisMonth = { preset: 'this_month' };
const demo = () => calcContext(buildDemoData(today), defaultSettings(), today);
type Out = Record<string, any>;

function session(ctx = demo(), options = {}) {
  const s = new ToolSession(ctx, [], options);
  return { s, run: (name: string, args: object) => s.run(name, JSON.stringify(args)) as Out, last: () => s.results.at(-1) as Result & Out };
}

describe('results: one for every local lookup, from the same values the model is sent', () => {
  it('versions every result and gives the same cents to the screen and the model', () => {
    const { s, run } = session();
    const calls: [string, object][] = [
      ['find_items', { query: '*', limit: null }], ['stock_list', { status: 'out', limit: null }],
      ['get_figures', { metric: 'profit', period: thisMonth }], ['get_figures', { metric: 'inventory_worth', period: null }],
      ['profit_summary', { period: thisMonth }], ['compare_periods', { metric: 'profit', a: thisMonth, b: { preset: 'last_month' } }],
      ['rank_items', { by: 'profit', period: thisMonth, limit: 3 }], ['slow_movers', { min_days: null, limit: null }],
      ['restock_candidates', { limit: null }],
    ];
    const outputs = calls.map(([name, args]) => run(name, args));
    const item = (outputs[0].items as Out[])[0].item_id;
    outputs.push(run('get_item', { item_id: item }));
    expect(s.results.map(r => r.kind)).toEqual(['stock_list', 'stock_list', 'figure', 'figure', 'profit_summary', 'comparison', 'ranking',
      'slow_stock', 'restock', 'item']);
    expect(new Set(s.results.map(r => r.id)).size).toBe(s.results.length);
    for (const r of s.results) expect(r).toMatchObject({ version: RESULTS_VERSION, asOf: today, currency: 'USD' });
    const [all, out, profit, worth, summary, compare, rank, slow, restock, one] = s.results as (Result & Out)[];
    expect(all.total).toBe(outputs[0].count);
    expect(out.total).toBe(outputs[1].count);
    expect(profit.figure.value).toEqual(outputs[2].value);
    expect(profit.figure.lines.map((l: Out) => l.amount)).toEqual(outputs[2].breakdown.map((l: Out) => l.amount));
    expect(worth).toMatchObject({ basis: outputs[3].basis, period: null, figure: { value: outputs[3].value } });
    expect(worth.figure.lines.map((l: Out) => [l.amount, l.estimate])).toEqual(outputs[3].breakdown.map((l: Out) => [l.amount, l.basis === 'estimate']));
    expect(summary.current.profit).toEqual(outputs[4].realized_profit);
    expect(compare.difference).toEqual(outputs[5].a_minus_b);
    expect(rank.rows.slice(0, 3).map((r: Out) => [r.itemId, r.profit])).toEqual(outputs[6].items.map((r: Out) => [r.item_id, r.profit]));
    expect(rank.total).toBe(outputs[6].count);
    expect([slow.total, slow.totalCost]).toEqual([outputs[7].count, outputs[7].total_cost]);
    expect(restock.rows.map((r: Out) => [r.priority, r.itemId])).toEqual(outputs[8].items.map((r: Out) => [r.priority, r.item_id]));
    expect(one.item).toMatchObject({ itemId: item, unitCost: outputs[9].unit_cost, onHandCost: outputs[9].on_hand_cost });
  });

  it('keeps model words out: a search shows its query only as the filter, and no private record fields', () => {
    const { item, data } = withItem({ name: 'Lamp', notes: 'PRIVATE', location: 'PRIVATE' });
    const { run, last } = session(calcContext(data, defaultSettings(), today));
    run('find_items', { query: 'lamp <b>', limit: null });
    expect(last()).toMatchObject({ kind: 'stock_list', title: 'Search results', filter: { status: 'all', query: 'lamp <b>' }, total: 0 });
    run('find_items', { query: 'lamp', limit: null });
    expect(last()).toMatchObject({ title: 'Search results', rows: [{ itemId: item.id, name: 'Lamp', position: 1 }] });
    expect(JSON.stringify(last())).not.toContain('PRIVATE');
  });

  it('draws nothing for a failed or refused lookup', () => {
    const { s, run } = session();
    expect(run('get_item', { item_id: 'nope' })).toMatchObject({ ok: false });
    expect(run('get_figures', { metric: 'profit', period: { from: '2026-12-01', to: '2027-01-01' } })).toMatchObject({ ok: false });
    expect(run('find_items', { query: '*', limit: 20 })).toMatchObject({ ok: true });
    expect(s.results).toHaveLength(1);
  });

  it('holds up to SCREEN_ROWS rows for the screen while the model gets its limit', () => {
    const { data } = withItem({ name: 'Base', quantity: 0 });
    const many: AppData = { ...data, items: Array.from({ length: 70 }, (_, i) => ({ ...data.items[0], id: 'i' + i, name: `Item ${String(i).padStart(2, '0')}` })) };
    const { run, last } = session(calcContext(many, defaultSettings(), today));
    const out = run('stock_list', { status: 'out', limit: 5 });
    expect(out).toMatchObject({ count: 70, truncated: true });
    expect(out.items).toHaveLength(5);
    expect(last()).toMatchObject({ total: 70, truncated: true });
    expect((last() as StockList).rows).toHaveLength(SCREEN_ROWS);
    // pick_from_list can name any position the screen shows: its schema stops at the same row.
    const pick = tools.find(t => t.name === 'pick_from_list')!.parameters.properties.position.anyOf[0];
    expect(pick).toMatchObject({ type: 'integer', maximum: SCREEN_ROWS });
  });
});

describe('actions on each card: local only, and only where they apply', () => {
  it('offers a sale only while selling is on and some are left, and restock only when low or out', () => {
    const { run, last } = session();
    run('find_items', { query: '*', limit: null });
    const rows = (last() as StockList).rows;
    for (const r of rows) {
      const types = r.actions.map(a => a.type);
      expect(types.slice(0, 2)).toEqual(['open_item', 'edit_item']);
      expect(types.includes('record_sale')).toBe(r.quantity > 0);
      expect(types.includes('restock')).toBe(r.status !== 'in_stock');
      for (const a of r.actions) expect(a).toMatchObject({ itemId: r.itemId });
    }
    const collector = calcContext(buildDemoData(today), { ...defaultSettings(), mode: 'collector' as const, collectorSalesEnabled: false }, today);
    const c = session(collector);
    c.run('find_items', { query: '*', limit: null });
    expect((c.last() as StockList).rows.flatMap(r => r.actions).some(a => a.type === 'record_sale')).toBe(false);
  });

  it('keeps a deleted item in a ranking, with its sales, but with no actions', () => {
    const { item, data } = withItem({ name: 'Gone' });
    const { data: sold } = recordSale(data, { itemId: item.id, saleDate: '2026-10-20', quantity: 1, salePrice: 20, priceMode: 'total',
      fees: 0, shipping: 0, notes: '', orderNumber: '' }, clock());
    const { run, last } = session(calcContext({ ...sold, items: [] }, defaultSettings(), '2026-10-30'));
    run('rank_items', { by: 'profit', period: thisMonth, limit: null });
    expect(last()).toMatchObject({ rows: [{ itemId: item.id, exists: false, units: 1, actions: [] }] });
  });

  it('opens a sale from an item card, and a screen from every result', () => {
    const { run, s } = session();
    run('rank_items', { by: 'units', period: thisMonth, limit: 1 });
    const top = (s.results[0] as Out).rows[0].itemId;
    run('get_item', { item_id: top });
    const card = s.results[1] as Out;
    expect(card.recentSales.length).toBeGreaterThan(0);
    for (const sale of card.recentSales) expect(sale.actions).toEqual([{ type: 'open_sale', saleId: sale.saleId }]);
    expect(s.results[0].actions).toEqual([{ type: 'open_page', page: 'insights' }]);
    expect(card.actions.map((a: Out) => a.type)).toEqual(expect.arrayContaining(['open_item', 'edit_item']));
  });
});

describe('the lookup gaps found on Dec 27', () => {
  it('lists every out-of-stock item, with or without an alert level', () => {
    const ctx = demo();
    const out = ctx.data.items.filter(i => i.quantity === 0);
    expect(out).toHaveLength(6);
    const { run } = session(ctx);
    const r = run('stock_list', { status: 'out', limit: null });
    expect(r).toMatchObject({ status: 'out', count: 6, units_in_stock: 0, truncated: false });
    expect(r.items.map((i: Out) => i.item_id).sort()).toEqual(out.map(i => i.id).sort());
    expect(r.items.filter((i: Out) => i.alert_level !== null)).toHaveLength(1);
    // Restock still means "has an alert level": the one out-of-stock item with one comes first there.
    expect(run('restock_candidates', { limit: null }).items.filter((i: Out) => i.status === 'out')).toHaveLength(1);
    expect(run('stock_list', { status: 'low', limit: null }).items.every((i: Out) => i.status === 'low')).toBe(true);
  });

  it('answers "how did this month go" in one round, matching the dashboard and the other tools', () => {
    const { run, last } = session();
    const r = run('profit_summary', { period: thisMonth });
    const s = last() as ProfitSummary;
    const figure = (metric: string, period: object) => run('get_figures', { metric, period }).value;
    expect(r.realized_profit).toEqual(figure('profit', thisMonth));
    expect(r.realized_profit.cents).toBe(54047);
    expect(r.revenue).toEqual(figure('revenue', thisMonth));
    expect(r.total_selling_expenses).toEqual(figure('expenses', thisMonth));
    expect(r.revenue.cents - r.cost_of_goods_sold.cents - r.marketplace_fees.cents - r.shipping_paid.cents - r.other_expenses.cents)
      .toBe(r.realized_profit.cents);
    expect(r.gross_profit.cents).toBe(r.revenue.cents - r.cost_of_goods_sold.cents);
    expect(r.margin).toBe((r.realized_profit.cents / r.revenue.cents * 100).toFixed(1) + '%');
    // The dashboard's comparison: month to date against the same days last month.
    const same = { from: '2026-11-01', to: '2026-11-27' };
    expect(r.prior).toMatchObject({ period: { start: same.from, end: same.to, label: 'the same days last month' } });
    expect(r.prior.realized_profit).toEqual(figure('profit', same));
    expect(r.change_from_prior.realized_profit.cents).toBe(r.realized_profit.cents - r.prior.realized_profit.cents);
    expect(s).toMatchObject({ kind: 'profit_summary', period: { start: '2026-12-01', end: today }, current: { profit: r.realized_profit },
      previous: { profit: r.prior.realized_profit }, change: { profit: r.change_from_prior.realized_profit } });
    expect(s.current.margin?.formatted).toBe(r.margin);
  });

  it('compares a range of dates with the same number of days before it, and last month with the month before', () => {
    const { run } = session();
    expect(run('profit_summary', { period: { from: '2026-12-10', to: '2026-12-19' } }).prior.period)
      .toEqual({ start: '2026-11-30', end: '2026-12-09', label: 'the previous 10 days' });
    expect(run('profit_summary', { period: { preset: 'last_month' } }).prior.period)
      .toMatchObject({ start: '2026-10-01', label: 'the same days the month before' });
    expect(run('profit_summary', { period: { preset: 'this_year' } }).prior.period)
      .toMatchObject({ start: '2025-01-01', end: '2025-12-27' });
  });

  it('gives no margin without revenue, and refuses while selling is off', () => {
    const { run } = session();
    const empty = run('profit_summary', { period: { from: '2020-01-01', to: '2020-01-31' } });
    expect(empty).toMatchObject({ sales: 0, margin: null, realized_profit: { cents: 0 } });
    const collector = calcContext(buildDemoData(today), { ...defaultSettings(), mode: 'collector' as const, collectorSalesEnabled: false }, today);
    expect(session(collector).run('profit_summary', { period: thisMonth })).toMatchObject({ error: 'not_allowed' });
  });
});

describe('"the second one": a position in the last list on screen', () => {
  it('names the row the person saw, and the last one', () => {
    const { run, last } = session();
    run('stock_list', { status: 'out', limit: 3 });
    const rows = (last() as StockList).rows;
    expect(run('pick_from_list', { position: 2, list: null })).toMatchObject({ ok: true,
      list: { kind: 'stock_list', title: 'Out of stock', position: 2, of: 6 }, item: { item_id: rows[1].itemId } });
    expect(run('pick_from_list', { position: 'last', list: null })).toMatchObject({ item: { item_id: rows[5].itemId }, list: { position: 6 } });
    // The model saw 3 rows; the screen shows all 6, and the position counts on screen.
    expect(run('pick_from_list', { position: 5, list: null })).toMatchObject({ ok: true, item: { item_id: rows[4].itemId } });
  });

  it('asks rather than guesses', () => {
    const { run } = session();
    expect(run('pick_from_list', { position: 1, list: null })).toMatchObject({ ok: false, error: 'not_found', message: expect.stringContaining('Ask') });
    run('restock_candidates', { limit: null });
    expect(run('pick_from_list', { position: 9, list: null })).toMatchObject({ ok: false, message: '"Restock first" has 4 items. Ask which one they mean.' });
    // Two lists for one question: which one?
    run('slow_movers', { min_days: null, limit: null });
    const which = run('pick_from_list', { position: 2, list: null });
    expect(which).toMatchObject({ ok: false, lists: [{ kind: 'restock' }, { kind: 'slow_stock' }] });
    expect(run('pick_from_list', { position: 2, list: 'restock' })).toMatchObject({ ok: true, list: { kind: 'restock' } });
    expect(run('pick_from_list', { position: 2, list: 'ranking' })).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('uses the latest list once a question has been answered', () => {
    const { s, run } = session();
    run('restock_candidates', { limit: null });
    s.endTurn();
    run('slow_movers', { min_days: null, limit: null });
    expect(run('pick_from_list', { position: 1, list: null })).toMatchObject({ ok: true, list: { kind: 'slow_stock' } });
  });

  it('carries over between a call and the chat, both ways, and stays the row that was shown', () => {
    const ctx = demo();
    const call = new ToolSession(ctx);
    call.run('stock_list', JSON.stringify({ status: 'low', limit: null }));
    const second = (call.results[0] as StockList).rows[1].itemId;
    call.endTurn();
    // The typed chat after the call: a new session, given the call's lists.
    const chat = new ToolSession(ctx, [], { shown: call.shown });
    expect(chat.run('pick_from_list', JSON.stringify({ position: 2, list: null }))).toMatchObject({ item: { item_id: second } });
    // Back in a call, after the records changed: still the row that was on screen.
    const changed = calcContext({ ...ctx.data, items: ctx.data.items.map(i => i.id === second ? { ...i, quantity: 0 } : i) }, ctx.settings, today);
    const next = new ToolSession(changed, [], { shown: chat.shown });
    expect(next.run('pick_from_list', JSON.stringify({ position: 2, list: null }))).toMatchObject({ item: { item_id: second, status: 'out' } });
    const gone = new ToolSession(calcContext({ ...ctx.data, items: ctx.data.items.filter(i => i.id !== second) }, ctx.settings, today), [], { shown: chat.shown });
    expect(gone.run('pick_from_list', JSON.stringify({ position: 2, list: null }))).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('remembers the last 6 lists and says which ones are past what the screen shows', () => {
    const { data } = withItem({ name: 'Base', quantity: 0 });
    const many: AppData = { ...data, items: Array.from({ length: 70 }, (_, i) => ({ ...data.items[0], id: 'i' + i, name: 'Item ' + i })) };
    const { s, run } = session(calcContext(many, defaultSettings(), today));
    for (let i = 0; i < 8; i++) { run('stock_list', { status: 'out', limit: 1 }); s.endTurn(); }
    expect(s.shown).toHaveLength(6);
    expect(run('pick_from_list', { position: 50, list: null })).toMatchObject({ ok: true });
    expect(run('pick_from_list', { position: 'last', list: null })).toMatchObject({ ok: true, list: { position: 50, of: 70 } });
    expect(s.shown[0].ids).toHaveLength(SCREEN_ROWS);
  });
});

describe('on_screen: only when the page draws results', () => {
  it('is absent by default and present once the page says it draws them', () => {
    expect(session().run('stock_list', { status: 'out', limit: 2 })).not.toHaveProperty('on_screen');
    const drawn = session(demo(), { screen: true });
    expect(drawn.run('stock_list', { status: 'out', limit: 2 })).toMatchObject({ on_screen: { kind: 'stock_list', rows: 6, total: 6 } });
    expect(drawn.run('profit_summary', { period: thisMonth })).toMatchObject({ on_screen: { kind: 'profit_summary' } });
    expect(drawn.run('pick_from_list', { position: 1, list: null })).not.toHaveProperty('on_screen');
    expect(drawn.run('get_item', { item_id: 'nope' })).not.toHaveProperty('on_screen');
  });
});
