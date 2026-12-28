import { describe, expect, it } from 'vitest';
import { buildDemoData } from '../../data/demo';
import { recordSale } from '../../domain/actions';
import { clock, withItem } from '../../domain/testUtils';
import { defaultSettings } from '../../domain/types';
import { calcContext } from '../../insights/calculations';
import { stale } from './drafts';
import { ToolSession } from './session';

const line = { name: 'Controller', quantity: 3, total_cost: 10, unit_cost: null, source: null, condition: null, category: 'Games', purchase_date: null };
const price = { quantity: 2, total_price: null, unit_price: 30, fees: 3, shipping: 2, sale_date: null, platform: 'eBay' };
const changes = { ...line, ...price, name: null, category: null, total_cost: null, quantity: null,
  unit_price: null, fees: null, shipping: null, platform: null };
const period = { preset: 'this_month' };

function setup() {
  const { item, data } = withItem({ name: 'Lamp', lowStockThreshold: 4, notes: 'PRIVATE', askingPrice: 20, estimatedValue: 18 });
  const { sale, data: sold } = recordSale(data, { itemId: item.id, saleDate: '2026-10-28', quantity: 1, salePrice: 20,
    priceMode: 'total', fees: 3, shipping: 1, notes: 'PRIVATE', orderNumber: 'PRIVATE' }, clock());
  const ctx = calcContext(sold, defaultSettings(), '2026-10-30');
  const session = new ToolSession(ctx);
  const run = (name: string, args: object) => session.run(name, JSON.stringify(args));
  return { item_id: item.id, sale, ctx, run, session };
}

describe('record tools', () => {
  it('looks up inventory and a bounded sale history without private fields', () => {
    const { run, item_id, sale } = setup();
    expect(run('find_items', { query: 'lamp', limit: 1 })).toMatchObject({ items: [{ item_id, quantity: 4 }] });
    const result = run('get_item', { item_id });
    expect(result).toMatchObject({ recent_sales: [{ sale_id: sale.id, realized_profit: { cents: 600 } }], days_without_sale: 2 });
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
    expect(run('get_item', { item_id: 'bad' })).toMatchObject({ error: 'not_found' });
    expect(run('restock_candidates', { limit: null })).toMatchObject({ items: [{ item_id, units_sold_last_30_days: 1 }] });
    expect(run('slow_movers', { min_days: 2, limit: null })).toMatchObject({ total_cost: { cents: 4000 } });
    expect(run('slow_movers', { min_days: 3, limit: null })).toMatchObject({ count: 0 });
  });
  it('matches Overview, distinguishes realized from projected and refuses fake historical snapshots', () => {
    const { run } = setup();
    for (const [metric, cents] of Object.entries({ profit: 600, revenue: 2000, expenses: 400 })) {
      expect(run('get_figures', { metric, period })).toMatchObject({ value: { cents }, basis: 'realized' });
      expect(run('compare_periods', { metric, a: period, b: { preset: 'last_month' } })).toMatchObject({ a_minus_b: { cents } });
    }
    expect(run('get_figures', { metric: 'inventory_cost', period: null })).toMatchObject({ value: { cents: 4000 } });
    expect(run('get_figures', { metric: 'spend', period: null })).toMatchObject({ value: { cents: 5000 } });
    expect(run('get_figures', { metric: 'inventory_worth', period: null })).toMatchObject({ breakdown: [
      { amount: { cents: 4000 } }, { amount: { cents: 8000 } }, { amount: { cents: 7200 } }] });
    expect(run('get_figures', { metric: 'projected_profit', period: null })).toMatchObject({ basis: 'projected' });
    expect(run('get_figures', { metric: 'inventory_cost', period })).toMatchObject({ error: 'invalid' });
    expect(run('get_figures', { metric: 'profit', period: { from: '2026-02-30', to: '2026-10-30' } })).toMatchObject({ error: 'invalid' });
    expect(run('rank_items', { by: 'profit', period, limit: null })).toMatchObject({ items: [{ profit: { cents: 600 } }] });
  });
  it('counts distinct SKUs and units before applying the row limit', () => {
    const { run, ctx } = setup();
    ctx.data = withItem({ quantity: 8, name: 'Another lamp' }, ctx.data).data;
    expect(run('find_items', { query: '*', limit: 1 })).toMatchObject({
      count: 2, units_in_stock: 12, items_in_stock: 2, truncated: true, items: [{ quantity: 4 }],
    });
  });
  it('respects collector mode and refuses oversized output', () => {
    const { run, ctx, item_id } = setup();
    ctx.settings.mode = 'collector';
    ctx.settings.collectorSalesEnabled = false;
    expect(run('propose_sale', { ...price, item_id })).toMatchObject({ error: 'not_allowed' });
    expect(run('get_figures', { metric: 'profit', period })).toMatchObject({ error: 'not_allowed' });
    ctx.data.items[0].name = '😃'.repeat(5000);
    expect(run('find_items', { query: '*', limit: null })).toMatchObject({ error: 'invalid' });
  });
});

describe('review-only proposals', () => {
  it('stages all lines together, keeps separate IDs, and only corrects the chosen draft', () => {
    const { run, session, ctx } = setup();
    const before = structuredClone(ctx.data);
    for (const bad of [{ unit_cost: 2 }, { total_cost: null }, { purchase_date: '2026-11-01' }, { quantity: 300, total_cost: 10 }]) {
      expect(run('propose_purchase', { items: [line, { ...line, ...bad }] })).toMatchObject({ error: 'invalid' });
      expect(session.cards).toHaveLength(0);
    }
    run('propose_purchase', { items: [line, { ...line, name: 'Mouse' }] });
    const [first, second] = session.cards;
    expect(first.id).not.toBe(second.id);
    expect(first).toMatchObject({ total: 10, item: { unitCost: 3.3333, purchaseDate: ctx.today } });
    const target = { kind: 'draft', id: second.id };
    run('propose_change', { target, changes: { ...changes, unit_cost: 20 } });
    expect(session.cards).toMatchObject([{ total: 10 }, { id: second.id, total: 60 }]);
    expect(run('propose_change', { target, changes: { ...changes, fees: 5 } })).toMatchObject({ error: 'invalid' });
    expect(ctx.data).toEqual(before);
  });
  it('rechecks stock, preserves price basis, and never commits sales or edits', () => {
    const { run, session, item_id, ctx, sale } = setup();
    const before = structuredClone(ctx.data);
    run('propose_sale', { ...price, item_id });
    const card = session.cards[0];
    expect(card).toMatchObject({ total: 60, profit: 35 });
    run('propose_change', { target: { kind: 'draft', id: card.id }, changes: { ...changes, quantity: 3 } });
    expect(session.cards[0]).toMatchObject({ total: 90 });
    run('propose_change', { target: { kind: 'draft', id: card.id }, changes: { ...changes, total_price: 70 } });
    expect(session.cards[0]).toMatchObject({ total: 70, profit: 35 });
    run('propose_change', { target: { kind: 'item', id: item_id }, changes: { ...changes, name: 'Red lamp' } });
    run('propose_change', { target: { kind: 'sale', id: sale.id }, changes: { ...changes, fees: 2 } });
    expect(session.cards[1]).toMatchObject({ itemId: item_id, item: { name: 'Red lamp' } });
    expect(session.cards[2]).toMatchObject({ saleId: sale.id, profit: 7 });
    expect(ctx.data).toEqual(before);
    expect(stale(ctx, card)).toBe(false);
    ctx.data.items[0].quantity = 1;
    expect(stale(ctx, card)).toBe(true);
    expect(run('propose_sale', { ...price, item_id })).toMatchObject({ error: 'invalid' });
  });
});

describe('reseller search', () => {
  it('finds normalized names and simple plurals, keeps SKU punctuation and suggests retrying misses', () => {
    const { ctx, run } = setup();
    for (const name of ['Pokémon Charizard card', "Levi's 501 jeans", 'Nike Dunk', 'Phone cases', 'Packing boxes']) {
      ctx.data = withItem({ name }, ctx.data).data;
    }
    const find = (query: string) => run('find_items', { query, limit: null });
    for (const [query, name] of [['pokemon', 'Pokémon Charizard card'], ['levis', "Levi's 501 jeans"],
      ['Levi’s', "Levi's 501 jeans"], ['nikes', 'Nike Dunk'], ['dunks', 'Nike Dunk'], ['nike dunks', 'Nike Dunk'],
      ['case', 'Phone cases'], ['box', 'Packing boxes']]) {
      expect(find(query), query).toMatchObject({ count: 1, items: [{ name }] });
    }
    expect(find(ctx.data.items[0].sku.toLowerCase())).toMatchObject({ count: 1, items: [{ name: 'Lamp' }] });
    for (const query of ['???', 'dunkz', 'Pokémon binders']) {
      expect(find(query)).toMatchObject({ count: 0, items: [], retry_hint: expect.stringMatching(/try/i) });
    }
  });
  it('counts full category matches once per item, even with overlapping names and a row limit', () => {
    const { ctx, run } = setup();
    for (const name of ['Mario Kart', 'Video game bundle']) {
      ctx.data = withItem({ name, category: 'Video Games', quantity: 3 }, ctx.data).data;
    }
    ctx.data = withItem({ name: 'Video camera', category: 'Electronics' }, ctx.data).data;
    for (const query of ['video games', 'video game', 'How many video games do I have?']) {
      expect(run('find_items', { query, limit: 1 })).toMatchObject({
        count: 2, units_in_stock: 6, truncated: true, items: [{ category: 'Video Games' }],
      });
    }
  });
});

describe('sale draft warnings', () => {
  it('distinguishes unknown fees and shipping from explicit zero, including after correction', () => {
    const { run, session, item_id } = setup();
    const draft = run('propose_sale', { ...price, quantity: 1, item_id, fees: null, shipping: null });
    expect(draft).toMatchObject({ drafts: [{ projected_profit: { cents: 2000 }, assumed_zero: ['fees', 'shipping'] }] });
    const target = { kind: 'draft', id: session.cards[0].id };
    expect(run('propose_change', { target, changes: { ...changes, fees: 0 } }))
      .toMatchObject({ drafts: [{ assumed_zero: ['shipping'] }] });
    expect(run('propose_change', { target, changes: { ...changes, shipping: 2 } }))
      .toMatchObject({ drafts: [{ assumed_zero: [], projected_profit: { cents: 1800 } }] });
    expect(run('propose_sale', { ...price, item_id, fees: null, shipping: 0 }))
      .toMatchObject({ drafts: [{ assumed_zero: ['fees'] }] });
  });
  it('warns as soon as combined unsaved sales exceed stock, across turns and after revisions', () => {
    const { run, session, item_id, ctx } = setup();
    const sell = (quantity: number) => run('propose_sale', { ...price, item_id, quantity });
    expect(sell(1)).not.toHaveProperty('stock_warnings');
    expect(sell(3)).not.toHaveProperty('stock_warnings');
    const next = new ToolSession(ctx, session.cards);
    const result = next.run('propose_sale', JSON.stringify({ ...price, item_id, quantity: 3 }));
    const [first, second, third] = next.cards;
    expect(result).toMatchObject({ stock_warnings: [{ draft_id: third.id, on_hand: 4, requested: 7, over_by: 3 }] });
    const revise = (id: string, quantity: number) => next.run('propose_change', JSON.stringify({
      target: { kind: 'draft', id }, changes: { ...changes, quantity },
    }));
    expect(revise(second.id, 1)).toMatchObject({ stock_warnings: [{ draft_id: third.id, over_by: 1 }] });
    expect(revise(third.id, 2)).not.toHaveProperty('stock_warnings');
    expect(revise(first.id, 2)).toMatchObject({ stock_warnings: [{ draft_id: third.id, over_by: 1 }] });
    expect(ctx.data.items[0].quantity).toBe(4);
  });
  it('separates SKUs and counts only incremental units when editing a saved sale', () => {
    const { run, ctx, item_id, sale } = setup();
    const other = withItem({ name: 'Other' }, ctx.data);
    ctx.data = other.data;
    run('propose_sale', { ...price, item_id, quantity: 4 });
    expect(run('propose_sale', { ...price, item_id: other.item.id })).not.toHaveProperty('stock_warnings');
    const target = { kind: 'sale', id: sale.id };
    expect(run('propose_change', { target, changes: { ...changes, fees: 0 } })).not.toHaveProperty('stock_warnings');
    expect(run('propose_change', { target, changes: { ...changes, quantity: 2 } }))
      .toMatchObject({ stock_warnings: [{ item_id, requested: 5, over_by: 1 }] });
  });
});

describe('AI-05 and AI-06 · precise counts and separate suggestions', () => {
  const today = '2026-12-27';
  const session = new ToolSession(calcContext(buildDemoData(today), defaultSettings(), today));
  const find = (query: string) => session.run('find_items', JSON.stringify({ query, limit: 20 }));
  it('joins split names and handles number plurals without including larger sizes', () => {
    for (const [q, pattern] of [['gameboy', /Game Boy/], ['air pods', /AirPods/], ['candle giftbox', /Gift Box/],
      ['jordan 1s', /Jordan 1/], ['size 10.5', /Size 10\.5/]] as const) {
      expect(find(q), q).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ name: expect.stringMatching(pattern) })]) });
    }
    expect(find('size 10')).toMatchObject({ count: 1, items: [{ name: expect.stringContaining('Panda') }] });
    expect(find('candles')).toMatchObject({ count: 5, units_in_stock: 66 });
  });
  it('keeps partial and cross-field matches out of stock totals and suggests available categories', () => {
    for (const [q, pattern] of [['pokemon cards', /Pokémon/], ['n64 games', /N64/], ['grateful dead shirt', /Grateful Dead/]] as const) {
      const result = find(q);
      expect(result, q).toMatchObject({ count: 0, units_in_stock: 0, items: [],
        suggestions: expect.arrayContaining([expect.objectContaining({ name: expect.stringMatching(pattern), counted: false })]) });
      expect(JSON.parse(JSON.stringify(result)).suggestions.length).toBeLessThanOrEqual(5);
    }
    for (const query of ['shoes', 'vintage clothes', 'ps5']) {
      expect(find(query)).toMatchObject({ count: 0, categories: expect.arrayContaining(['Sneakers', 'Vintage Apparel']) });
    }
  });
});

// Offline reference answers. These check the underlying tools, independently of
// how a future model interprets a particular question or chooses its arguments.
describe('December 27 reseller trial · demo records', () => {
  const today = '2026-12-27';
  const ctx = calcContext(buildDemoData(today), defaultSettings(), today);
  const run = (name: string, args: object) => new ToolSession(ctx).run(name, JSON.stringify(args));

  it('computes profit and month-over-month change from sales', () => {
    expect(run('get_figures', { metric: 'profit', period })).toMatchObject({ value: { cents: 54047 } });
    expect(run('compare_periods', { metric: 'profit', a: period, b: { preset: 'last_month' } }))
      .toMatchObject({ b: { value: { cents: 23678 } }, a_minus_b: { cents: 30369 } });
    expect(run('get_figures', { metric: 'profit', period: { preset: 'this_year' } })).toMatchObject({ value: { cents: 181241 } });
  });

  it('distinguishes sales volume from profitability', () => {
    expect(run('rank_items', { by: 'units', period, limit: 1 })).toMatchObject({
      items: [{ name: expect.stringContaining('Lavender'), units: 9 }],
    });
    expect(run('rank_items', { by: 'profit', period, limit: 1 })).toMatchObject({
      items: [{ name: expect.stringContaining('Gift Box'), profit: { cents: 13240 } }],
    });
  });

  it('reports idle stock at cost and lists restock candidates with on-hand quantities', () => {
    expect(run('slow_movers', { min_days: null, limit: null })).toMatchObject({ count: 11, total_cost: { cents: 198870 } });
    const candidate = (name: string, quantity: number) => expect.objectContaining({ name: expect.stringContaining(name), quantity });
    expect(run('restock_candidates', { limit: null })).toMatchObject({ count: 4, items: expect.arrayContaining([
      candidate('Cedar & Sage', 0), candidate('Lavender', 6), candidate('Booster Bundle', 2), candidate('Gift Box', 4),
    ]) });
  });

  it('lists restock candidates in an explicit order, out of stock first, whatever sells fastest', () => {
    const r = run('restock_candidates', { limit: null }) as { order: string; items: { name: string; priority: number; status: string; units_sold_last_30_days: number }[] };
    expect(r.order).toMatch(/^Restock in priority order: out of stock first/);
    expect(r.items.map(i => [i.priority, i.status])).toEqual([[1, 'out'], [2, 'low'], [3, 'low'], [4, 'low']]);
    expect(r.items[0].name).toContain('Cedar & Sage');
    // Lavender sells fastest but still has stock, so it comes after the item that has none.
    expect(Math.max(...r.items.map(i => i.units_sold_last_30_days))).toBe(r.items[1].units_sold_last_30_days);
  });

  it('keeps the lot total on correction and discloses missing eBay costs without saving', () => {
    const before = structuredClone(ctx.data);
    const session = new ToolSession(ctx);
    session.run('propose_purchase', JSON.stringify({ items: [{ ...line, quantity: 15, total_cost: 300 }] }));
    const target = { kind: 'draft', id: session.cards[0].id };
    session.run('propose_change', JSON.stringify({ target, changes: { ...changes, quantity: 12 } }));
    expect(session.cards).toMatchObject([{ id: target.id, total: 300, item: { quantity: 12, unitCost: 25 } }]);
    const item_id = ctx.data.items.find(i => i.name.startsWith('Air Jordan'))!.id;
    expect(session.run('propose_sale', JSON.stringify({ ...price, quantity: 1, item_id, total_price: 320, unit_price: null,
      fees: null, shipping: null }))).toMatchObject({ drafts: [{ assumed_zero: ['fees', 'shipping'] }] });
    expect(ctx.data).toEqual(before);
  });
});
