import { expect, it } from 'vitest';
import { checkedCall, parseArguments, tools, validArguments } from './tools';

it('exposes only the read, list and proposal tools, with strict schemas', () => {
  expect(tools.map(t => t.name)).toEqual(['find_items', 'get_item', 'get_figures', 'profit_summary', 'compare_periods',
    'rank_items', 'slow_movers', 'restock_candidates', 'stock_list', 'pick_from_list', 'propose_purchase', 'propose_sale', 'propose_change']);
  for (const t of tools) {
    expect(t.strict).toBe(true);
    expect(t.parameters.additionalProperties).toBe(false);
    expect(t.parameters.required).toEqual(Object.keys(t.parameters.properties));
  }
  expect(checkedCall('save', {})).toBeNull();
  expect(parseArguments('[]')).toBeNull();
  expect(parseArguments('{')).toBeNull();
  expect(validArguments('find_items', { query: 'lamp', limit: 21 })).toBe(false);
  expect(validArguments('find_items', { query: 'lamp', limit: null })).toBe(true);
});

it('checks strict nested arguments before running any tool', () => {
  const line = { name: 'Lamp', quantity: 3, total_cost: 10, unit_cost: null, condition: null,
    category: null, purchase_date: null, source: null };
  expect(validArguments('propose_purchase', { items: [line] })).toBe(true);
  for (const patch of [{ quantity: 0 }, { quantity: 1.5 }, { total_cost: 1.005 }, { total_cost: '10' },
    { name: '  ' }, { name: 'a\nb' }, { source: undefined }, { id: 'override' }]) {
    expect(validArguments('propose_purchase', { items: [line, { ...line, ...patch }] })).toBe(false);
  }
  const metric = 'profit';
  expect(validArguments('get_figures', { metric, period: { preset: 'last_month' } })).toBe(true);
  expect(validArguments('get_figures', { metric, period: { from: '2026-12-01', to: '2026-12-31' } })).toBe(true);
  expect(validArguments('get_figures', { metric, period: { preset: 'today' } })).toBe(false);
});
