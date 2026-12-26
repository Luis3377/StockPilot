import { expect, it, vi } from 'vitest';
import { Demo } from './demo';
import { toolEvents } from './events';

const order = { name: 'Electronics', quantity: 30, amount: 500, basis: 'total' };
const expenses = { feePercent: 13, shipping: 0, fees: 0 };
const sale = { sku: 'SP-0001', quantity: 2, amount: 25, basis: 'each', ...expenses };

it('solves the pallet example to the cent, keeps all 30 in the purchase and applies only on explicit confirmation', () => {
  const demo = new Demo();
  demo.run('purchase', JSON.stringify(order));
  demo.run('target', JSON.stringify({ quantity: 25, desiredProfit: 500, ...expenses }));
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
  const handler = toolEvents(d, send, vi.fn());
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
