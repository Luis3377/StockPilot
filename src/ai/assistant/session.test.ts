import { describe, expect, it } from 'vitest';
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
