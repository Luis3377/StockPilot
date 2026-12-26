import { it, expect, vi } from 'vitest';
import { voiceRequest } from '../src/voiceSession';

const origin = 'https://owner.example';
const env = { OWNER_ORIGIN: origin, VOICE_ENABLED: 'true', TRIAL_ID: 'one', OPENAI_API_KEY: 'mock-provider', VOICE_PASS: 'a'.repeat(64) };
const offer = 'v=0\r\nm=audio 9 test\r\nm=application 9 test\r\n';
const request = (body = offer, source = origin, pass = env.VOICE_PASS) => new Request(origin + '/voice/session', {
  method: 'POST', headers: { Origin: source, Authorization: 'Bearer ' + pass, 'Content-Type': 'application/sdp' }, body,
});

it('defaults off and validates origin, pass, configuration and audio before reserving', async () => {
  const claim = vi.fn(async () => true), provider = vi.fn();
  for (const patch of [{ VOICE_ENABLED: 'false' }, { VOICE_PASS: '' }, { OPENAI_API_KEY: '' }, { TRIAL_ID: '' }, { OWNER_ORIGIN: '' }]) {
    expect((await voiceRequest(request(), { ...env, ...patch }, claim, provider)).ok).toBe(false);
  }
  for (const req of [request(offer, 'https://other.example'), request(offer, origin, 'wrong'), request('x'.repeat(65537)),
    request('bad'), request(offer + 'm=video 9 test')]) expect((await voiceRequest(req, env, claim, provider)).ok).toBe(false);
  expect(claim).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it('permits one attempt and returns only the audio answer', async () => {
  const provider = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json({ transport: { sdp: 'v=0 answer' }, secret: 'redacted' }));
  const claim = vi.fn(async () => false).mockResolvedValueOnce(true);
  const first = await voiceRequest(request(), env, claim, provider);
  expect(first.status).toBe(201);
  expect(await first.json()).toEqual({ sdp: 'v=0 answer' });
  expect(provider.mock.calls[0][0]).toBe('https://api.openai.com/v1/live/sessions');
  const payload = JSON.parse(String(provider.mock.calls[0][1]?.body));
  expect(payload.transport.sdp).toBe(offer);
  expect(payload.session.delegation.responses.tools.map((t: { name: string }) => t.name)).toEqual(
    ['inventory', 'purchase', 'sale', 'what_if', 'target']);
  expect((await voiceRequest(request(), env, claim, provider)).status).toBe(409);
  expect(provider).toHaveBeenCalledTimes(1);
});

it('never relays provider errors or retries', async () => {
  const provider = vi.fn(async () => new Response('sensitive', { status: 429 }));
  const result = await voiceRequest(request(), env, async () => true, provider);
  expect(result.status).toBe(502);
  expect(await result.text()).toBe('{}');
  expect(provider).toHaveBeenCalledTimes(1);
});
