import { expect, it, vi } from 'vitest';
import { calcContext } from '../../insights/calculations';
import { defaultSettings, emptyData } from '../../domain/types';
import { quoteBytes, type Quote } from './quote';
import { sample } from '../attachments/fixtures';
import { AttachmentsUnavailable, CONTINUITY_CONSENT, Gateway, hasContinuity, type Status, type Turn } from './gateway';
import { answer, event, meta, mockStatus, requestTools, signed, usage } from './mock';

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

const uploads: Status = {
  ...mockStatus, features: { chat: true, attachments: true, continuity: true }, userScope: 'A'.repeat(22),
  consent: { required: '2027-01-v3', given: '2027-01-v3' },
  limits: { ...mockStatus.limits, attachments: { maxPhotos: 4, maxPages: 10, maxSide: 2048, maxImageBytes: 2097152,
    maxTotalBytes: 12582912, mediaTypes: ['image/jpeg'], documentsPerDay: 30 } },
};
const preview = { pages: ['first','second'].map(data => ({ mediaType: 'image/jpeg' as const, data })), pdf: true, hashes: [] };

it('checks status without sending bytes before same-origin extraction with v3, independent of hostname', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(uploads))
    .mockImplementationOnce(async (_, init) => Response.json({
      requestId: JSON.parse(String(init?.body)).requestId, document: sample(), usage: { allowance: mockStatus.allowance }
    }));
  expect(hasContinuity(uploads)).toBe(true);
  await new Gateway(request).extract(preview, 'purchase_document', ctx, 'demo', uploads, input().signal);
  expect(request.mock.calls).toEqual([
    ['/api/ai/status', expect.objectContaining({ method:'GET', cache:'no-store', body:undefined })],
    ['/api/ai/attachments/extract', expect.objectContaining({ method:'POST', credentials:'same-origin',
      headers:expect.objectContaining({'X-StockPilot-Consent':'2027-01-v3'}) })],
  ]);
});

it('refuses real data, stale consent, missing limits and non-boolean flags before any fetch', async () => {
  const request = vi.fn<typeof fetch>();
  const g = new Gateway(request);
  const attempt = (s: Status, dataset: 'demo' | 'real' = 'demo') =>
    expect(g.extract(preview, 'purchase_document', ctx, dataset, s, input().signal)).rejects.toThrow(AttachmentsUnavailable);
  await attempt({ ...uploads, realRecords:true }, 'real');
  await attempt({ ...uploads, consent: { required: CONTINUITY_CONSENT, given: CONTINUITY_CONSENT } });
  await attempt({ ...uploads, consent: { ...uploads.consent, given: null } });
  await attempt({ ...uploads, limits: mockStatus.limits });
  await attempt({ ...uploads, features: {chat:true, attachments:'true' as unknown as boolean} });
  expect(request).not.toHaveBeenCalled();
});

it('cancelling the status check or tightening limits prevents a prepared upload', async () => {
  const controller = new AbortController();
  const changed = structuredClone(uploads);
  changed.limits.attachments!.maxSide = 1000;
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(changed))
    .mockImplementationOnce(async () => { controller.abort(); return Response.json(uploads); });
  const extract = () => new Gateway(request).extract(preview, 'purchase_document', ctx, 'demo', uploads, controller.signal);
  await expect(extract()).rejects.toThrow(AttachmentsUnavailable);
  await expect(extract()).rejects.toThrow();
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/ai/status','/api/ai/status']);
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
  expect(b.items[1]).toEqual(signed({ type: 'reasoning', id: 'rs', encrypted_content: 'opaque' }));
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
    turn.history = [[{ type: 'message', role: 'user', content: '📦'.repeat(200) }, signed({ type: 'message', content: 'ok' })]];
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

it('echoes every signed item in order, preserving opaque fields and displaying only deltas', async () => {
  const items = [
    signed({ type: 'reasoning', encrypted_content: 'opaque', summary: [{ text: 'private' }] }, 'sig-a'),
    signed({ type: 'function_call', name: call.name, call_id: call.call_id, status: 'completed',
      arguments: '{  "limit":1, "query":"Lamp" }' }, 'sig-b'),
  ];
  const tail = [signed({ type: 'message', content: [{ text: 'never display this' }], extra: { a: [1, null] } }, 'sig-c')];
  const start = meta + event('tool_call', call) + event('state', { items }) + usage + event('done', { status: 'requires_tool_results' });
  const end = meta + event('text.delta', { text: 'My ' }) + event('text.delta', { text: 'reply' }) +
    event('state', { items: tail }) + usage + event('done', { status: 'completed' });
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(start)).mockResolvedValueOnce(response(end))
    .mockResolvedValueOnce(response(answer('Done')));
  const g = new Gateway(request);
  const result = await g.chat(input());
  expect(result.reply).toBe('My reply');
  await g.chat({ ...input(), history: result.history });
  const [, b, c] = request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).items);
  expect(b.slice(1, 3)).toEqual(items);
  expect(b[3]).toMatchObject({ type: 'function_call_output', call_id: call.call_id });
  expect(c.slice(0, -1)).toEqual([...b, ...tail]);
});

it('returns invalid for malformed tool JSON without losing the original signed call', async () => {
  const item = signed({ ...call, type: 'function_call', arguments: '{bad' });
  const start = meta + event('tool_call', { ...call, arguments: null }) + event('state', { items: [item] }) +
    usage + event('done', { status: 'requires_tool_results' });
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(start)).mockResolvedValueOnce(response(answer('Clarify')));
  await new Gateway(request).chat(input());
  const { items } = JSON.parse(String(request.mock.calls[1][1]?.body));
  expect(items[1]).toEqual(item);
  expect(JSON.parse(items[2].output)).toMatchObject({ ok: false, error: 'invalid' });
});

it('rejects unsigned or malformed wrappers, mismatched calls and replays from earlier turns', async () => {
  const wrap = signed({ type: 'message' });
  for (const item of [wrap.item, { ...wrap, sig: '' }, { ...wrap, extra: true }, { ...wrap, item: null },
    signed({ type: 'function_call', call_id: 'unannounced', name: 'get_item', arguments: '{}' })]) {
    const body = meta + event('text.delta', { text: 'Hello' }) + event('state', { items: [item] }) + usage +
      event('done', { status: 'completed' });
    await expect(new Gateway(async () => response(body)).chat(input())).rejects.toThrow('invalid_stream');
  }
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(requestTools(call)))
    .mockResolvedValueOnce(response(answer('Done'))).mockResolvedValueOnce(response(requestTools(call)));
  const g = new Gateway(request), { history } = await g.chat(input());
  await expect(g.chat({ ...input(), history })).rejects.toThrow('invalid_stream');
  expect(request).toHaveBeenCalledTimes(3);
});

const continuity = { ...mockStatus, features:{...mockStatus.features,continuity:true},
  consent:{required:CONTINUITY_CONSENT,given:CONTINUITY_CONSENT},userScope:'A'.repeat(22) };
const quote: Quote = {type:'quote',source:'voice',pairs:[{user:'How many?',assistant:'Three'}],drafts:[]};

it('fails closed for old consent, missing scope, switched-off quotes and stale drafts',async ()=>{
  const request = vi.fn<typeof fetch>().mockImplementation(async()=>Response.json(continuity));
  const g = new Gateway(request);
  await expect(g.chat({...input(),quote})).rejects.toThrow('continuity_off');
  await expect(g.chat({...input(),status:{...continuity,consent:mockStatus.consent},quote})).rejects.toThrow();
  await expect(g.chat({...input(),status:{...continuity,userScope:undefined},quote})).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  for (const invalid of [{...quote,source:'text' as const},{...quote,drafts:[{id:'stale',label:'gone'}]}])
    await expect(g.chat({...input(),status:continuity,quote:invalid})).rejects.toThrow('invalid quote');
  expect(request.mock.calls.every(([path])=>path==='/api/ai/status')).toBe(true);
});

it('bounds quotes across calls without rewriting signed history',async ()=>{
  const earlier = {...quote,pairs:Array.from({length:6},(_,i)=>({user:String(i),assistant:'a'.repeat(500)})),
    drafts:[{id:'old',label:'old'}]};
  const signedReply = signed({type:'message',content:'earlier'});
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(continuity))
    .mockResolvedValueOnce(response(answer('ok')));
  const g = new Gateway(request);
  const next = {...quote,pairs:[{user:'later',assistant:'茶'.repeat(980)}]};
  const result = await g.chat({...input(),status:continuity,quote:next,
    history:[[earlier,{type:'message',role:'user',content:'old'},signedReply]]});
  const [old,latest] = result.history.map(group=>group[0] as Quote);
  expect(latest).toEqual(next);
  expect(old.pairs).toEqual(earlier.pairs.slice(-1));
  expect(old.drafts).toEqual([]);
  expect(quoteBytes(old)+quoteBytes(latest)).toBeLessThanOrEqual(4096);
  expect(result.history[0].at(-1)).toBe(signedReply);
  expect(earlier.drafts).toHaveLength(1);
});
