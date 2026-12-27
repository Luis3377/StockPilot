import { it, expect, vi } from 'vitest';
import { voiceRequest } from '../src/voiceSession';

const origin = 'https://owner.example';
const env = { OWNER_ORIGIN: origin, VOICE_ENABLED: 'true', TRIAL_ID: 'one', OPENAI_API_KEY: 'mock-provider', VOICE_PASS: 'a'.repeat(64) };
const arm = vi.fn(async (_id: string, _at: number) => {});
const offer = 'v=0\r\nm=audio 9 test\r\nm=application 9 test\r\n';
const request = (body = offer, source = origin, pass = env.VOICE_PASS) => new Request(origin + '/voice/session', {
  method: 'POST', headers: { Origin: source, Authorization: 'Bearer ' + pass, 'Content-Type': 'application/sdp' }, body,
});

it('defaults off and validates origin, pass, configuration and audio before reserving', async () => {
  const claim = vi.fn(async () => true), provider = vi.fn();
  for (const patch of [{ VOICE_ENABLED: 'false' }, { VOICE_PASS: '' }, { OPENAI_API_KEY: '' }, { TRIAL_ID: '' }, { OWNER_ORIGIN: '' }]) {
    expect((await voiceRequest(request(), { ...env, ...patch }, { claim, arm }, provider)).ok).toBe(false);
  }
  for (const req of [request(offer, 'https://other.example'), request(offer, origin, 'wrong'), request('x'.repeat(65537)),
    request('bad'), request(offer + 'm=video 9 test')]) expect((await voiceRequest(req, env, { claim, arm }, provider)).ok).toBe(false);
  expect(claim).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it('permits one attempt and returns only the audio answer', async () => {
  const provider = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json({ session: { id: 'sess_only_on_server' }, transport: { sdp: 'v=0 answer' }, secret: 'redacted' }));
  const claim = vi.fn(async () => false).mockResolvedValueOnce(true);
  const before = Date.now();
  const first = await voiceRequest(request(), env, { claim, arm }, provider);
  expect(arm).toHaveBeenCalledWith('sess_only_on_server', expect.any(Number));
  expect(arm.mock.calls[0][1]).toBeGreaterThanOrEqual(before + 180000);
  expect(arm.mock.calls[0][1]).toBeLessThanOrEqual(Date.now() + 180000);
  expect(first.status).toBe(201);
  expect(await first.json()).toEqual({ sdp: 'v=0 answer' });
  expect(provider.mock.calls[0][0]).toBe('https://api.openai.com/v1/live/sessions');
  const payload = JSON.parse(String(provider.mock.calls[0][1]?.body));
  expect(payload.session.client.data_channel.allowed_client_events).toEqual([
    'response.item.create', 'response.create', 'session.close',
  ]);
  expect(payload.session.store).toBe(false);
  expect(payload.session.delegation.responses).not.toHaveProperty('store');
  expect(payload.session.delegation.responses).toMatchObject({
    parallel_tool_calls: false, max_output_tokens: 1000, reasoning: { effort: 'low' }, service_tier: 'default',
  });
  expect(payload.session.delegation.responses.tools.every((tool: { strict: boolean }) => tool.strict)).toBe(true);
  expect(payload.transport.sdp).toBe(offer);
  expect(payload.session.delegation.responses.tools.map((t: { name: string }) => t.name)).toEqual(
    ['inventory', 'purchase', 'rename_purchase', 'sale', 'what_if', 'target']);
  expect((await voiceRequest(request(), env, { claim, arm }, provider)).status).toBe(409);
  expect(provider).toHaveBeenCalledTimes(1);
});

it('never relays provider errors or retries', async () => {
  const provider = vi.fn(async () => new Response('sensitive', { status: 429 }));
  const result = await voiceRequest(request(), env, { claim: async () => true, arm }, provider);
  expect(result.status).toBe(502);
  expect(await result.text()).toBe('{}');
  expect(provider).toHaveBeenCalledTimes(1);
});

it('withholds the answer if no session ID can be scheduled', async () => {
  const send = vi.fn(async () => Response.json({ transport: { sdp: 'v=0 private' } }));
  const trial = { claim: async () => true, arm: vi.fn() };
  const result = await voiceRequest(request(), env, trial, send);
  expect(result.status).toBe(502);
  expect(trial.arm).not.toHaveBeenCalled();
  expect(await result.text()).toBe('{}');
});

it('tries to close immediately and fails closed if storage cannot arm', async () => {
  const send = vi.fn(async (url: string | URL | Request) => String(url).endsWith('/attach')
    ? new Response(null, { status: 503 })
    : Response.json({ session: { id: 'sess_test' }, transport: { sdp: 'v=0 private' } }));
  const result = await voiceRequest(request(), env, {
    claim: async () => true, arm: async () => { throw new Error('Storage failed'); },
  }, send);
  expect(result.status).toBe(502);
  expect(await result.text()).toBe('{}');
  expect(send.mock.calls[1][0]).toBe('https://api.openai.com/v1/live/sessions/sess_test/attach');
});
