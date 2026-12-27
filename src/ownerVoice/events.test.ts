import { expect, it, vi } from 'vitest';
import { Demo } from './demo';
import { toolEvents } from './events';

function session() {
  const d = new Demo(), send = vi.fn(), stop = vi.fn();
  const handle = toolEvents(d, send, vi.fn(), stop);
  let sequence = 0;
  function round(tool = 'inventory', outcome = 'completed') {
    const id = String(++sequence);
    const emit = (type: string, item?: { type: string; call_id: string; name: string; arguments: string }) =>
      handle({ delegation_id: 'task', event: { type: 'response.' + type, response: { id }, item } });
    emit('created');
    if (tool) emit('output_item.done', { type: 'function_call', call_id: 'c' + id, name: tool,
      arguments: tool === 'purchase' ? JSON.stringify({ name: 'Lamp', quantity: 1, amount: 3, basis: 'each' }) : '{}' });
    emit(outcome);
  }
  return { round, d, send, stop };
}

it('stops before the fifth consecutive tool round can edit a draft or continue a loop', () => {
  const { d, send, stop, round } = session();
  for (let i = 0; i < 4; i++) round();
  expect(stop).not.toHaveBeenCalled();
  round('', 'cancelled');
  round('purchase');
  round('inventory');
  expect(d.draft).toBeUndefined();
  expect(stop).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(8);
});

it('a completed answer resets the consecutive count but never the 12-round call budget', () => {
  const { send, stop, round } = session();
  for (let turn = 0; turn < 3; turn++) {
    for (let i = 0; i < 4; i++) round();
    round('');
  }
  expect(stop).not.toHaveBeenCalled();
  round();
  expect(stop).toHaveBeenCalledTimes(1);
  expect(send.mock.calls.filter(([msg]) => msg.type === 'response.create')).toHaveLength(12);
});
