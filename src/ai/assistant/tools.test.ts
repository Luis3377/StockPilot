import { describe, expect, it } from 'vitest';
import type { PeriodKey } from '../../domain/dates';
import { MAX_ARGUMENT_CHARS, PERIOD_PRESETS, TOOLS, checkToolCall, modelTools } from './tools';

// The presets must be exactly the app's period keys, both ways.
const presets: readonly PeriodKey[] = PERIOD_PRESETS;
type Missing = Exclude<PeriodKey, (typeof PERIOD_PRESETS)[number]>;
const noneMissing: [Missing] extends [never] ? true : false = true;

const call = (name: string, args: unknown) => checkToolCall(name, JSON.stringify(args));
const purchaseItem = (over: Record<string, unknown> = {}) => ({
  name: 'Xbox controller', quantity: 15, total_cost: 300, unit_cost: null, condition: null, category: null, purchase_date: null, source: null, ...over,
});
const sale = (over: Record<string, unknown> = {}) => ({
  item_id: 'item-1', quantity: 3, total_price: null, unit_price: 35, fees: null, shipping: null, sale_date: null, platform: null, ...over,
});
const thisMonth = { preset: 'this_month', from: null, to: null };

function walk(schema: Record<string, unknown>, visit: (s: Record<string, unknown>) => void) {
  visit(schema);
  for (const child of Object.values((schema.properties as Record<string, Record<string, unknown>>) ?? {})) walk(child, visit);
  if (schema.items) walk(schema.items as Record<string, unknown>, visit);
}

describe('assistant tools', () => {
  it('match the app’s period keys', () => {
    expect(presets).toHaveLength(7);
    expect(noneMissing).toBe(true);
  });

  it('have unique, valid names, and only propose_* tools make drafts', () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]{1,64}$/);
      expect(t.effect === 'draft').toBe(t.name.startsWith('propose_'));
    }
  });

  it('are sent in strict form: every field required, nothing extra, only basic keywords', () => {
    const allowed = new Set(['type', 'description', 'enum', 'properties', 'required', 'additionalProperties', 'items']);
    for (const tool of modelTools()) {
      expect(tool.strict).toBe(true);
      walk(tool.parameters, (s) => {
        for (const key of Object.keys(s)) expect(allowed.has(key)).toBe(true);
        if (s.properties) {
          expect(s.required).toEqual(Object.keys(s.properties as object));
          expect(s.additionalProperties).toBe(false);
        }
      });
    }
  });

  it('accept the owner’s examples', () => {
    expect(call('propose_purchase', { items: [purchaseItem()] })).toMatchObject({ ok: true, name: 'propose_purchase' });
    expect(call('propose_sale', sale()).ok).toBe(true);
    expect(call('propose_change', { target_kind: 'draft', target_id: 'd1', changes: [{ field: 'total_cost', value: '$270' }] }).ok).toBe(true);
    expect(call('slow_movers', { min_days: null, limit: 10 }).ok).toBe(true);
    expect(call('restock_candidates', { limit: null }).ok).toBe(true);
    expect(call('get_figures', { metric: 'profit', period: thisMonth }).ok).toBe(true);
    expect(call('compare_periods', { metric: 'revenue', a: thisMonth, b: { preset: null, from: '2026-11-01', to: '2026-11-30' } }).ok).toBe(true);
    expect(call('find_items', { query: 'xbox', limit: null }).ok).toBe(true);
  });

  it('refuse unknown tools, bad JSON and over-long arguments', () => {
    expect(checkToolCall('save_sale', '{}')).toEqual({ ok: false, problem: 'unknown tool' });
    expect(checkToolCall(42, '{}')).toEqual({ ok: false, problem: 'unknown tool' });
    expect(checkToolCall('find_items', '{"query": ')).toEqual({ ok: false, problem: 'arguments are not valid JSON' });
    expect(checkToolCall('find_items', 'x'.repeat(MAX_ARGUMENT_CHARS + 1))).toEqual({ ok: false, problem: 'arguments too long' });
  });

  it('refuse missing, extra and wrongly typed fields', () => {
    expect(call('find_items', { query: 'lamp' })).toMatchObject({ ok: false });
    expect(call('find_items', { query: 'lamp', limit: null, save: true })).toMatchObject({ ok: false });
    expect(call('find_items', { query: '', limit: null })).toMatchObject({ ok: false, problem: 'query is empty' });
    expect(call('find_items', { query: 'lamp', limit: 21 })).toMatchObject({ ok: false, problem: 'limit is out of range' });
    expect(call('find_items', { query: 'lamp\u0007', limit: null })).toMatchObject({ ok: false, problem: 'query has control characters' });
    expect(call('propose_sale', sale({ quantity: 1.5 }))).toMatchObject({ ok: false, problem: 'quantity must be a whole number' });
    expect(call('propose_sale', sale({ unit_price: 35.555 }))).toMatchObject({ ok: false, problem: 'unit_price has more than two decimals' });
    expect(call('propose_sale', sale({ unit_price: -1 }))).toMatchObject({ ok: false, problem: 'unit_price is out of range' });
    expect(call('propose_sale', sale({ sale_date: '2026-02-30' }))).toMatchObject({ ok: false, problem: 'sale_date is not a real date' });
    expect(call('get_figures', { metric: 'net_worth', period: thisMonth })).toMatchObject({ ok: false });
    expect(call('propose_purchase', { items: [] })).toMatchObject({ ok: false, problem: 'items is empty' });
  });

  it('need exactly one of each or total, and one way of giving a period', () => {
    expect(call('propose_sale', sale({ total_price: 105 }))).toMatchObject({ ok: false });
    expect(call('propose_sale', sale({ unit_price: null }))).toMatchObject({ ok: false });
    expect(call('propose_purchase', { items: [purchaseItem(), purchaseItem({ unit_cost: 20 })] })).toMatchObject({ ok: false, problem: expect.stringContaining('items[1]') });
    expect(call('get_figures', { metric: 'profit', period: { preset: 'this_month', from: '2026-12-01', to: null } })).toMatchObject({ ok: false });
    expect(call('get_figures', { metric: 'profit', period: { preset: null, from: '2026-12-10', to: '2026-12-01' } })).toMatchObject({ ok: false, problem: 'period: from is after to' });
    expect(call('propose_change', { target_kind: 'sale', target_id: 's1', changes: [{ field: 'fees', value: '3' }, { field: 'fees', value: '4' }] })).toMatchObject({ ok: false });
  });
});
