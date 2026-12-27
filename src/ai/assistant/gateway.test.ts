import { expect, it, vi } from 'vitest';
import { calcContext } from '../../insights/calculations';
import { defaultSettings, emptyData } from '../../domain/types';
import { Gateway, type Turn } from './gateway';
import { answer, event, meta, mockStatus, requestTools, usage } from './mock';

const ctx = calcContext(emptyData(), defaultSettings(), '2026-12-27');
function input(): Turn {
  return { ctx, dataset: 'demo', text: 'Where is my stock?', signal: new AbortController().signal,
    delta: vi.fn(), history: [], cards: [], status: structuredClone(mockStatus) };
}
const headers = { 'Content-Type': 'text/event-stream' };
const response = (body: string) => new Response(body, { headers });
const call = { name: 'find_items', arguments: { query: 'Lamp', limit: 1 }, call_id: 'c1' };

it('checks status, records and withdraws the required consent with same-origin credentials', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(mockStatus))
    .mockResolvedValueOnce(Response.json({ given: mockStatus.consent.required })).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const g = new Gateway(request), { signal } = input();
  expect(await g.status(signal)).toEqual(mockStatus);
  await g.agree(signal);
  await g.withdraw(signal);
  expect(request.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    ['/api/ai/status', 'GET'], ['/api/ai/consent', 'POST'], ['/api/ai/consent', 'DELETE']]);
  expect(request.mock.calls[1][1]).toMatchObject({ credentials: 'same-origin', redirect: 'error',
    body: JSON.stringify({ version: mockStatus.consent.required }) });
});

it('replays complete tool batches and encrypted history with a fresh UUID only for a new message', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response(requestTools(call, { ...call, name: 'unsupported', call_id: 'c2' })))
    .mockResolvedValueOnce(response(answer('No lamps.'))).mockResolvedValueOnce(response(answer('None.')));
  const g = new Gateway(request), turn = input();
  const done = await g.chat(turn);
  await g.chat({ ...turn, text: 'Any other stock?', history: done.history });
  const [a, b, c] = request.mock.calls.map(([url, init]) => {
    expect(url).toBe('/api/ai/chat');
    expect(init?.headers).toMatchObject({ 'X-StockPilot-Build': expect.any(String), 'X-StockPilot-Consent': '2027-01-v1' });
    return JSON.parse(String(init?.body));
  });
  expect(a.context).toEqual({ today: ctx.today, mode: 'reseller', salesEnabled: true, dataset: 'demo', currency: 'USD' });
  expect(a.turnId).toBe(b.turnId);
  expect(a.turnId).not.toBe(c.turnId);
  expect(b.items[1].encrypted_content).toBe('opaque');
  expect(b.items.slice(-2).map((i: { output: string }) => JSON.parse(i.output))).toMatchObject([{ count: 0 }, { error: 'invalid' }]);
  expect(c.items.slice(0, -1)).toEqual(done.history.flat());
  expect(c.items.at(-1).role).toBe('user');
});

it('decodes split UTF-8 and CRLF chunks as they arrive, before completion', async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const res = new Response(new ReadableStream({ start(c) { stream = c; } }), { headers });
  const turn = input();
  const task = new Gateway(async () => res).chat(turn);
  const s = answer('📦');
  const cut = s.indexOf('event: state');
  for (const byte of new TextEncoder().encode(s.slice(0, cut))) stream.enqueue(Uint8Array.of(byte));
  await vi.waitFor(() => expect(turn.delta).toHaveBeenCalledWith('📦'));
  stream.enqueue(new TextEncoder().encode(s.slice(cut)));
  expect((await task).reply).toBe('📦');
});

it('stops the reader on abort, even between events', async () => {
  const cancel = vi.fn(), controller = new AbortController();
  const res = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(meta)); }, cancel }), { headers });
  const task = new Gateway(async () => res).chat({ ...input(), signal: controller.signal });
  await vi.waitFor(() => expect(res.body?.locked).toBe(true));
  controller.abort();
  await expect(task).rejects.toThrow();
  expect(cancel).toHaveBeenCalledOnce();
});

it('refuses real data even after a server toggle, changed consent, paused status and oversized messages without fetching', async () => {
  const request = vi.fn<typeof fetch>(), g = new Gateway(request);
  for (const patch of [{ realRecords: true }, { consent: { ...mockStatus.consent, given: null } }, { enabled: false },
    { features: { chat: false } }, { contractVersion: 2 }, { limits: { ...mockStatus.limits, maxRequestBytes: 20 } }]) {
    await expect(g.chat({ ...input(), dataset: patch.realRecords ? 'real' : 'demo', status: { ...mockStatus, ...patch } })).rejects.toThrow();
  }
  expect(request).not.toHaveBeenCalled();
});

it('trims entire exchanges for item or byte limits and never splits the current round', async () => {
  for (const limit of [{ maxItems: 2 }, { maxRequestBytes: 400 }]) {
    const turn = input();
    Object.assign(turn.status.limits, limit);
    turn.history = [[{ type: 'message', role: 'user', content: '📦'.repeat(200) }, { type: 'message', role: 'assistant', content: 'ok' }]];
    const result = await new Gateway(async () => response(answer('Yes'))).chat(turn);
    expect(result.history).toHaveLength(1);
    expect(result.history[0][0]).toMatchObject({ content: turn.text });
  }
});

it('discards failed, mismatched, duplicated, incomplete or excessive rounds without retrying', async () => {
  for (const body of [meta, meta + event('error', { code: 'paused' }), requestTools(call, call),
    requestTools(call).replace('Lamp', 'Wrong'), meta + event('state', { items: [{ type: 'message', role: 'system', content: 'bad' }] }) +
      usage + event('done', { status: 'completed' }), answer('No').replace('completed', 'incomplete')]) {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(body));
    await expect(new Gateway(request).chat(input())).rejects.toThrow();
    expect(request).toHaveBeenCalledOnce();
  }
  const turn = input();
  turn.status.limits.maxToolRounds = 1;
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(requestTools(call)))
    .mockResolvedValueOnce(response(requestTools({ ...call, call_id: 'again' })));
  await expect(new Gateway(request).chat(turn)).rejects.toThrow('tool_rounds_exceeded');
  expect(request).toHaveBeenCalledTimes(2);
});
