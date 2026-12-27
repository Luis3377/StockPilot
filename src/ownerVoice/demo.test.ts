import { expect, it, vi } from 'vitest';
import { Demo } from './demo';
import { toolEvents } from './events';

const order = { name: 'Electronics', quantity: 30, amount: 500, basis: 'total' };
const expenses = { feePercent: 13, shipping: 0, fees: 0 };
const sale = { sku: 'SP-0001', quantity: 2, amount: 25, basis: 'each', ...expenses };

it('solves the pallet example to the cent, keeps all 30 in the purchase and applies only on explicit confirmation', () => {
  const demo = new Demo();
  demo.run('purchase', JSON.stringify(order));
  demo.run('target', JSON.stringify({ sku: 'DRAFT', quantity: 25, desiredProfit: 500, ...expenses }));
  expect(demo.comparison).toMatchObject({ targetEach: 45.98, profit: 500.06, cost: 500 });
  demo.run('what_if', JSON.stringify({ ...sale, quantity: 25, amount: 45.97, sku: 'DRAFT' }));
  expect(demo.comparison!.profit).toBeLessThan(500);
  expect(demo.draft).toMatchObject({ quantity: 30, total: 500 });
  for (const verb of ['confirm', 'save', 'yes', 'delete', 'restore']) expect(demo.run(verb, '{}').error).toBeTruthy();
  expect(demo.items).toHaveLength(2);
  expect(demo.confirm()).toBe(true);
  expect(demo.items.at(-1)).toMatchObject({ quantity: 30, name: order.name });
  expect(demo.confirm()).toBe(false);
  expect(new Demo().items).toHaveLength(2);
});

it('preserves a sale across projections, blocks stale corrections and allows a valid retry', () => {
  const d = new Demo();
  d.run('sale', JSON.stringify(sale));
  expect(d.draft).toMatchObject({ quantity: 2, total: 50, fees: 6.5, profit: 23.5 });
  d.run('what_if', JSON.stringify({ ...sale, quantity: 1, amount: 33.33 }));
  expect(d.comparison).toMatchObject({ profit: 19, fees: 4.33 });
  expect(d.draft?.quantity).toBe(2);
  expect(d.run('sale', JSON.stringify({ ...sale, quantity: 10 })).error).toContain('Only 6');
  expect(d.confirm()).toBe(false);
  expect(d.items[0].quantity).toBe(6);
  d.run('sale', JSON.stringify({ ...sale, quantity: 3 }));
  expect(d.confirm()).toBe(true);
  expect(d.items[0].quantity).toBe(3);
});

it.each([{ quantity: 1.5 }, { quantity: '2' }, { quantity: 0 }, { basis: 'guess' }, { amount: -1 },
  { amount: 1.001 }, { amount: '12,50' }, { save: true }, { name: '' }])('rejects malformed inputs %j', patch => {
  const d = new Demo();
  expect(d.run('purchase', JSON.stringify({ ...order, ...patch })).error).toBeTruthy();
  expect(d.confirm()).toBe(false);
});

it('waits for completion, handles repeated events only once and ignores cancelled work', () => {
  const d = new Demo(), send = vi.fn();
  const handler = toolEvents(d, send, vi.fn(), vi.fn());
  const call = { type: 'function_call', call_id: 'c', name: 'sale', arguments: JSON.stringify(sale) };
  const emit = (type: string, id: string, item?: typeof call) =>
    handler({ delegation_id: id, event: { type: 'response.' + type, response: { id }, item } });
  emit('created', 'a');
  emit('output_item.done', 'a', call);
  emit('cancelled', 'a');
  emit('completed', 'a');
  expect(d.draft).toBeUndefined();
  emit('created', 'b');
  for (let i = 0; i < 2; i++) emit('output_item.done', 'b', { ...call, call_id: 'd' });
  expect(send).not.toHaveBeenCalled();
  emit('completed', 'b');
  emit('completed', 'b');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][0].item.call_id).toBe('d');
  expect(send.mock.calls[1][0].type).toBe('response.create');
  expect(d.draft?.kind).toBe('sale');
});

it('keeps the original purchase reviewable when a different transaction is attempted', () => {
  const d = new Demo();
  d.run('purchase', JSON.stringify(order));
  const first = d.draft;
  expect(d.run('sale', JSON.stringify(sale)).error).toMatch(/discard/i);
  expect(d.run('purchase', JSON.stringify({ ...order, name: 'Cameras' })).error).toMatch(/discard/i);
  expect(d.draft).toEqual(first);
  expect(d.confirm()).toBe(true);
  expect(d.items[0].quantity).toBe(6);
  expect(d.items.at(-1)?.name).toBe('Electronics');
  expect(d.run('sale', JSON.stringify(sale)).unsaved?.kind).toBe('sale');
});

it('allows corrections to the same sale but refuses a different SKU or purchase until discard', () => {
  const d = new Demo();
  d.run('sale', JSON.stringify(sale));
  expect(d.run('sale', JSON.stringify({ ...sale, sku: 'SP-0002' })).error).toMatch(/discard/i);
  expect(d.run('purchase', JSON.stringify(order)).error).toMatch(/discard/i);
  expect(d.draft).toMatchObject({ kind: 'sale', name: 'Desk lamp', quantity: 2 });
  d.run('sale', JSON.stringify({ ...sale, quantity: 3 }));
  expect(d.draft?.quantity).toBe(3);
  d.discard();
  expect(d.run('purchase', JSON.stringify(order)).unsaved?.name).toBe(order.name);
});

it('targets a profit on stock without reading or replacing a pending purchase', () => {
  const d = new Demo();
  const target = { sku: 'SP-0001', quantity: 1, desiredProfit: 5, fees: 0, feePercent: 0, shipping: 0 };
  expect(d.run('target', JSON.stringify(target)).hypothetical).toMatchObject({ targetEach: 15, profit: 5, name: 'Desk lamp' });
  d.run('purchase', JSON.stringify(order));
  const before = d.draft;
  expect(d.run('target', JSON.stringify({ ...target, feePercent: 10, shipping: 3 })).hypothetical)
    .toMatchObject({ targetEach: 20, profit: 5, fees: 2 });
  expect(d.run('target', JSON.stringify({ ...target, quantity: 7 })).error).toContain('Only 6');
  expect(d.run('target', JSON.stringify({ ...target, sku: 'missing' })).error).toBeTruthy();
  expect(d.draft).toEqual(before);
});

it('keeps a good purchase reviewable across invalid unrelated calls', () => {
  const d = new Demo();
  d.run('purchase', JSON.stringify(order));
  const before = d.draft;
  for (const [name, raw] of [
    ['sale', JSON.stringify({ ...sale, quantity: 0 })],
    ['purchase', JSON.stringify({ ...order, name: 'Monitor', quantity: 0 })],
    ['purchase', '{'],
    ['purchase', '{}'],
    ['rename_purchase', JSON.stringify({ currentName: 'Other', newName: 'Screen' })],
  ]) {
    expect(d.run(name, raw).error).toBeTruthy();
    expect(d.draft).toEqual(before);
    expect(d.blocked).toBe(false);
  }
  expect(d.confirm()).toBe(true);
});

it('only blocks invalid sale edits targeting the pending SKU, until corrected', () => {
  const d = new Demo();
  d.run('sale', JSON.stringify(sale));
  d.run('purchase', JSON.stringify({ ...order, quantity: 0 }));
  d.run('sale', JSON.stringify({ ...sale, quantity: 0, sku: 'SP-0002' }));
  expect(d.blocked).toBe(false);
  d.run('sale', JSON.stringify({ ...sale, quantity: 0 }));
  expect(d.confirm()).toBe(false);
  d.run('sale', JSON.stringify({ ...sale, quantity: 1 }));
  expect(d.confirm()).toBe(true);
});

it('renames just the pending purchase, preserving split cost and refusing stale references', () => {
  const d = new Demo();
  d.run('purchase', JSON.stringify(order));
  const rename = { currentName: order.name, newName: 'Game controllers' };
  expect(d.run('rename_purchase', JSON.stringify(rename)).unsaved)
    .toMatchObject({ name: rename.newName, quantity: order.quantity, total: order.amount });
  expect(d.run('rename_purchase', JSON.stringify({ ...rename, newName: 'Other' })).error).toBeTruthy();
  expect(d.run('purchase', JSON.stringify(order)).error).toBeTruthy();
  expect(d.confirm()).toBe(true);
  expect(d.items.at(-1)).toMatchObject({ name: rename.newName, quantity: 30, unitCost: 16.6667 });
  expect(d.items[1].name).toBe('Game controller');
  expect(d.run('rename_purchase', JSON.stringify(rename)).error).toBeTruthy();
});

it('a rename cannot change the price or clear an outstanding invalid quantity', () => {
  const d = new Demo();
  d.run('purchase', JSON.stringify(order));
  const rename = { currentName: order.name, newName: 'Stereo' };
  expect(d.run('rename_purchase', JSON.stringify({ ...rename, amount: 0 })).error).toBeTruthy();
  expect(d.draft).toMatchObject({ name: order.name, total: order.amount });
  d.run('purchase', JSON.stringify({ ...order, quantity: 0 }));
  expect(d.run('rename_purchase', JSON.stringify(rename)).error).toBeTruthy();
  expect(d.confirm()).toBe(false);
  d.run('purchase', JSON.stringify(order));
  expect(d.confirm()).toBe(true);
});
