import { expect, it, vi } from 'vitest';

import { ROUNDS, roundsAllowed, toolEvents } from './events';

function session() {
  let clock = 0;
  const d = { run: vi.fn(() => ({})), endTurn: vi.fn() }, send = vi.fn(), stop = vi.fn();
  const handle = toolEvents(d, send, vi.fn(), stop, () => clock);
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
  /** One question: a lookup round, then the spoken answer. */
  const question = () => { round(); round(''); };
  const outputs = () => send.mock.calls.map(([msg]) => msg).filter(m => m.type === 'response.item.create').map(m => JSON.parse(m.item.output));
  return { round, question, d, send, stop, outputs, wait: (seconds: number) => { clock += seconds * 1000; } };
}

it('stops before the fifth consecutive tool round can edit a draft or continue a loop', () => {
  const { d, send, stop, round } = session();
  for (let i = 0; i < 4; i++) round();
  expect(stop).not.toHaveBeenCalled();
  round('', 'cancelled');
  round('purchase');
  round('inventory');
  expect(d.run).toHaveBeenCalledTimes(4);
  expect(stop).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(8);
});

it('allows 6 rounds to start, then 1 more every 20 seconds: 21 in a 5-minute call', () => {
  expect([0, 19, 20, 60, 300].map(roundsAllowed)).toEqual([6, 6, 7, 9, 21]);
  // A question every 15 seconds for 5 minutes, each needing one lookup: the 12 that used to end the call are no limit.
  const { d, stop, question, wait } = session();
  for (let i = 0; i < 21; i++) { question(); wait(15); }
  expect(stop).not.toHaveBeenCalled();
  expect(d.run).toHaveBeenCalledTimes(21);
  expect(d.endTurn).toHaveBeenCalledTimes(21);
});

it('past the budget, refuses the lookup and keeps the call; the third refusal ends it', () => {
  const { d, send, stop, question, wait, outputs } = session();
  for (let i = 0; i < ROUNDS.start; i++) question();
  expect(d.run).toHaveBeenCalledTimes(6);
  question();
  expect(d.run).toHaveBeenCalledTimes(6);
  expect(stop).not.toHaveBeenCalled();
  expect(outputs().at(-1)).toMatchObject({ ok: false, error: 'not_allowed', message: expect.stringContaining('try again in a few seconds') });
  // The refusal still lets the assistant say so.
  expect(send.mock.calls.at(-1)![0]).toEqual({ type: 'response.create' });
  // 20 seconds later there is room for one more.
  wait(20);
  question();
  expect(d.run).toHaveBeenCalledTimes(7);
  question();
  expect(stop).not.toHaveBeenCalled();
  question();
  expect(stop).toHaveBeenCalledWith('Tool limit reached. Call ended. Review any unsaved draft.');
  expect(d.run).toHaveBeenCalledTimes(7);
});

it('caps what the delegated rounds can cost at the rate the call is charged', () => {
  // Every round the call can make, refusals included, over the longest call (15 minutes).
  const most = roundsAllowed(15 * 60) + ROUNDS.refusals - 1;
  // At most about $0.0015 a delegated gpt-6-luna round, against the $0.01 a minute the charge leaves over voice.
  expect(most * 1500).toBeLessThanOrEqual(15 * 10_000);
  expect(roundsAllowed(60) * 1500).toBeLessThanOrEqual(2 * 10_000);
});
