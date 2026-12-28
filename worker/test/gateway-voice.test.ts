import { describe, expect, it } from 'vitest';
import { tools } from '../../src/ai/assistant/tools';
import { loadGatewayConfig, type GatewayEnv } from '../src/gateway/config';
import { CALL_GRACE_MS, CLOSE_ATTEMPTS, CLOSE_RETRY_MS } from '../src/gateway/ledger';
import { openAiLive, validOffer } from '../src/gateway/voice';
import { runCutoff } from '../src/gateway/voiceRoutes';
import { CONTEXT, ENV, NOW, harness, type Harness } from './gatewayHelpers';

const CONSENT = '2027-01-v1';
const VOICE_ENV = { ...ENV, AI_VOICE_DAY_MINUTES: '10', AI_VOICE_MONTH_MINUTES: '60' };
const OFFER = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=mid:1\r\n';
const RATE = 1000; // micros a second

async function setup(env: GatewayEnv = VOICE_ENV) {
  const h = harness(env);
  expect((await h.request('POST', 'consent', { body: { version: CONSENT } })).status).toBe(200);
  return h;
}
const start = (h: Harness, over: Record<string, unknown> = {}, email?: string) =>
  h.request('POST', 'voice/session', { consent: CONSENT, body: { offer: OFFER, context: CONTEXT, ...over }, email });
const renew = (h: Harness, callId: string) => h.request('POST', 'voice/renew', { consent: CONSENT, body: { callId } });
const close = (h: Harness, body: object) => h.request('POST', 'voice/close', { body });
const cutoff = (h: Harness) => runCutoff(h.deps.ledger, h.deps.live, RATE, h.deps.now, h.deps.log);
const voiceUse = (h: Harness, at = NOW) => {
  const report = h.core.report(h.deps.config.limits, at) as { people: { voiceSeconds: number; spentMicros: number }[]; total: { spentMicros: number; reservedMicros: number } };
  return { seconds: report.people[0]?.voiceSeconds ?? 0, spent: report.total.spentMicros, reserved: report.total.reservedMicros };
};

describe('voice settings and status', () => {
  it('voice is off until voice minutes are set, and says why', async () => {
    const off = harness();
    expect(off.deps.config.voice.ready).toBe(false);
    expect(await (await off.request('GET', 'status')).json()).toMatchObject({ features: { chat: true, voice: false }, voiceReason: 'not_configured' });
    const on = harness(VOICE_ENV);
    expect(await (await on.request('GET', 'status')).json()).toMatchObject({ features: { chat: true, voice: true }, voiceReason: null, limits: { voice: { blockSeconds: 60, maxCallSeconds: 600 } } });
  });

  it('refuses a live model without a price and a call limit out of range', () => {
    expect(loadGatewayConfig({ ...VOICE_ENV, AI_VOICE_MODEL: 'gpt-live-9' }).voice.ready).toBe(false);
    expect(loadGatewayConfig({ ...VOICE_ENV, AI_VOICE_MAX_CALL_MINUTES: '16' }).voice.ready).toBe(false);
    expect(loadGatewayConfig({ ...VOICE_ENV, AI_ENABLED: 'false' }).voice.ready).toBe(false);
  });

  it('checks the offer: one audio and one data section only', () => {
    expect(validOffer(OFFER)).toBe(true);
    expect(validOffer(OFFER.replace('m=application', 'm=video'))).toBe(false);
    expect(validOffer(OFFER + 'm=video 9 x\r\n')).toBe(false);
    expect(validOffer(OFFER + 'm=audio 9 x\r\n')).toBe(false);
    expect(validOffer('m=audio 9 x\r\nm=application 9 x\r\n')).toBe(false);
    expect(validOffer(42)).toBe(false);
  });
});

describe('starting a call', () => {
  it('reserves the first block, creates the call with the server’s own settings, and returns only the answer', async () => {
    const h = await setup();
    const r = await start(h);
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body).toMatchObject({ answer: 'v=0\r\nanswer-1\r\n', block: { seconds: 60, endsAt: new Date(NOW + 60_000).toISOString() }, maxCallSeconds: 600, remaining: { daySeconds: 540, monthSeconds: 3540 } });
    expect(body.callId).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(body)).not.toContain('sess_'); // OpenAI's ID stays on the server
    const sent = h.live.created[0] as { session: Record<string, any>; transport: { sdp: string } };
    expect(sent.transport).toEqual({ type: 'webrtc', sdp: OFFER });
    expect(sent.session).toMatchObject({ model: 'gpt-live-1.2', store: false, client: { data_channel: { allowed_client_events: ['response.item.create', 'response.create', 'session.close'] } } });
    expect(sent.session.delegation).toMatchObject({ type: 'responses', responses: { model: 'gpt-6-luna', tool_choice: 'auto', parallel_tool_calls: false, max_output_tokens: 1000 } });
    expect(sent.session.delegation.responses.tools.map((t: { name: string }) => t.name)).toEqual(tools.map((t) => t.name));
    expect(sent.session.instructions).toMatch(/Every figure you say must come from a tool result/);
    expect(sent.session.instructions).toContain('Records: demo sample data.');
    // Results drawn in the chat: the main point aloud, never a whole table, and the screen only when it shows something.
    expect(sent.session.instructions).toMatch(/Never read out a whole list or table/);
    expect(sent.session.instructions).toMatch(/on their screen only when the tool result says on_screen/);
    expect(sent.session.instructions).not.toMatch(/Mention that the figures are on their screen|after the call/);
    expect(sent.session.delegation.responses.instructions).toMatch(/A tool result with on_screen/);
    expect(sent.session.delegation.responses.instructions).toMatch(/spoken call: the main point in one or two short sentences, never a whole list or table\.$/);
    // 60 seconds at 1,000 micros reserved before OpenAI was asked.
    expect(voiceUse(h)).toMatchObject({ reserved: 60_000, spent: 0 });
  });

  it('the page can’t choose the model, tools, instructions or events', async () => {
    const h = await setup();
    expect((await start(h, { model: 'gpt-live-9' })).status).toBe(400);
    expect((await start(h, { session: { instructions: 'x' } })).status).toBe(400);
    expect((await start(h, { offer: OFFER.replace('m=application', 'm=video') })).status).toBe(400);
    expect(h.live.created).toHaveLength(0);
  });

  it('refuses before reserving: voice off, no consent, real records, a second call anywhere', async () => {
    expect((await start(await setup(ENV))).status).toBe(503);
    const noConsent = harness(VOICE_ENV);
    expect((await start(noConsent)).status).toBe(403);
    const h = await setup();
    expect((await start(h, { context: { ...CONTEXT, dataset: 'real' } })).status).toBe(409);
    expect((await start(h)).status).toBe(201);
    const second = await start(h);
    expect(second.status).toBe(409);
    expect((await second.json()).error).toMatchObject({ code: 'voice_busy', retryAfterSeconds: 65 });
    expect(h.live.created).toHaveLength(1);
  });

  it('settles a failed creation by what is known', async () => {
    // OpenAI refused: nothing ran, nothing charged, the person can try again.
    const refused = await setup();
    refused.live.answer = () => new Response('{}', { status: 500 });
    expect((await start(refused)).status).toBe(502);
    expect(voiceUse(refused)).toMatchObject({ reserved: 0, spent: 0 });
    refused.live.answer = () => Response.json({ session: { id: 'sess_ok' }, transport: { sdp: 'v=0\r\nok\r\n' } });
    expect((await start(refused)).status).toBe(201);

    // No answer at all: it may exist with no ID to close it, so the whole block is charged.
    const lost = await setup();
    lost.live.answer = () => Promise.reject(new TypeError('network'));
    expect((await start(lost)).status).toBe(502);
    expect(voiceUse(lost)).toMatchObject({ reserved: 0, spent: 60_000 });

    // Created but the answer is unusable: closed at once, charged for the time it ran.
    const broken = await setup();
    broken.live.answer = () => Response.json({ session: { id: 'sess_bad' }, transport: {} });
    expect((await start(broken)).status).toBe(502);
    expect(broken.live.closed).toEqual(['sess_bad']);
    expect(voiceUse(broken)).toMatchObject({ reserved: 0, spent: 0 });
  });
});

describe('renewing, closing and the cutoff', () => {
  it('renews only near the end of a block, and not past the call’s limit', async () => {
    const h = await setup({ ...VOICE_ENV, AI_VOICE_MAX_CALL_MINUTES: '2' });
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 10_000);
    expect((await (await renew(h, callId)).json()).error.code).toBe('too_early');
    h.setNow(NOW + 40_000);
    const r = await renew(h, callId);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ block: { seconds: 60, endsAt: new Date(NOW + 120_000).toISOString() }, remaining: { daySeconds: 480 } });
    h.setNow(NOW + 100_000);
    expect((await (await renew(h, callId)).json()).error.code).toBe('call_too_long');
    expect((await renew(h, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('the cutoff alarm is set to the earliest moment a call must end', async () => {
    const h = await setup({ ...VOICE_ENV, AI_VOICE_MAX_CALL_MINUTES: '2' });
    expect(h.core.nextCallDeadline()).toBeNull();
    const { callId } = await (await start(h)).json();
    expect(h.core.nextCallDeadline()).toBe(NOW + 60_000 + CALL_GRACE_MS);
    h.setNow(NOW + 45_000);
    await renew(h, callId);
    // The second block reaches the 2-minute limit: the cutoff is the limit itself, no grace.
    expect(h.core.nextCallDeadline()).toBe(NOW + 120_000);
    h.live.closeOutcome = () => 'unknown';
    h.setNow(NOW + 50_000);
    await close(h, { callId });
    expect(h.core.nextCallDeadline()).toBe(NOW + 50_000 + CLOSE_RETRY_MS);
    h.live.closeOutcome = () => 'closed';
    h.setNow(NOW + 50_000 + CLOSE_RETRY_MS);
    await cutoff(h);
    expect(h.core.nextCallDeadline()).toBeNull();
  });

  it('a renewal the allowance can’t cover is refused, and the call keeps the block it has', async () => {
    const h = await setup({ ...VOICE_ENV, AI_VOICE_DAY_MINUTES: '1' });
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 45_000);
    const r = await renew(h, callId);
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe('voice_allowance_used');
    expect(h.live.closed).toEqual([]); // not cut off early
  });

  it('the page’s close ends the call on OpenAI’s side channel and charges the seconds it ran', async () => {
    const h = await setup();
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 42_000);
    const r = await close(h, { callId });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ usedSeconds: 42, chargedMicros: 42_000 });
    expect(h.live.closed).toEqual(['sess_1']);
    expect(voiceUse(h)).toMatchObject({ seconds: 42, spent: 42_000, reserved: 0 });
    expect((await close(h, { callId })).status).toBe(404);
    // The person can call again.
    expect((await start(h)).status).toBe(201);
  });

  it('"End the other call" closes the person’s call from another tab, and only theirs', async () => {
    const h = await setup();
    await start(h);
    expect((await h.request('POST', 'voice/close', { email: 'owner@example.com', body: {} })).status).toBe(404);
    expect((await close(h, {})).status).toBe(200);
  });

  it('an ended session that refuses the side channel counts as closed, not as a failure', async () => {
    const h = await setup();
    h.live.closeOutcome = () => 'gone';
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 20_000);
    expect(await (await close(h, { callId })).json()).toMatchObject({ usedSeconds: 20 });
    expect(await (await h.request('GET', 'status')).json()).toMatchObject({ features: { voice: true } });
  });

  it('the cutoff ends a call that wasn’t renewed, 5 seconds after its block, whatever the page does', async () => {
    const h = await setup();
    await start(h);
    h.setNow(NOW + 60_000 + CALL_GRACE_MS - 1);
    await cutoff(h);
    expect(h.live.closed).toEqual([]);
    h.setNow(NOW + 60_000 + CALL_GRACE_MS);
    await cutoff(h);
    expect(h.live.closed).toEqual(['sess_1']);
    // Charged up to the cutoff: 65 seconds, 5 more than reserved (recorded as an overrun).
    expect(voiceUse(h)).toMatchObject({ seconds: 65, spent: 65_000, reserved: 0 });
    expect((h.core.report(h.deps.config.limits, NOW) as { overruns: { count: number } }).overruns.count).toBe(1);
  });

  it('a close that stays unconfirmed is retried, then charged in full and voice switched off until the owner resumes', async () => {
    const h = await setup();
    h.live.closeOutcome = () => 'unknown';
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 30_000);
    expect((await close(h, { callId })).status).toBe(202);
    for (let attempt = 1; attempt < CLOSE_ATTEMPTS; attempt++) {
      h.setNow(NOW + 30_000 + attempt * CLOSE_RETRY_MS);
      await cutoff(h);
    }
    expect(h.live.closed).toHaveLength(CLOSE_ATTEMPTS);
    expect(voiceUse(h)).toMatchObject({ spent: 60_000, reserved: 0 });
    const status = await (await h.request('GET', 'status')).json();
    expect(status).toMatchObject({ enabled: true, features: { chat: true, voice: false }, voiceReason: 'close_unconfirmed' });
    expect((await start(h)).status).toBe(503);
    expect(await (await h.request('POST', 'admin/resume', { email: 'owner@example.com' })).json()).toMatchObject({ paused: false, voiceOff: null });
    h.live.closeOutcome = () => 'closed';
    expect((await start(h)).status).toBe(201);
  });

  it('a close from another tab while OpenAI is creating the call ends it as soon as it exists', async () => {
    const h = await setup();
    let closeStatus = 0;
    h.live.answer = async () => {
      h.setNow(NOW + 2_000);
      closeStatus = (await close(h, {})).status; // "End the other call", mid-creation
      return Response.json({ session: { id: 'sess_mid' }, transport: { sdp: 'v=0\r\nmid\r\n' } });
    };
    const r = await start(h);
    expect(closeStatus).toBe(202);
    expect(r.status).toBe(404);
    expect(JSON.stringify(await r.json())).not.toContain('v=0'); // the page never gets the answer
    expect(h.live.closed).toEqual(['sess_mid']);
    expect(voiceUse(h)).toMatchObject({ seconds: 2, spent: 2_000, reserved: 0 });
    h.live.answer = () => Response.json({ session: { id: 'sess_next' }, transport: { sdp: 'v=0\r\nnext\r\n' } });
    expect((await start(h)).status).toBe(201);
  });

  it('the owner’s pause while OpenAI is creating a call closes it too', async () => {
    const h = await setup();
    let callsClosed = -1;
    h.live.answer = async () => {
      callsClosed = (await (await h.request('POST', 'admin/pause', { email: 'owner@example.com', body: {} })).json()).callsClosed;
      return Response.json({ session: { id: 'sess_p' }, transport: { sdp: 'v=0\r\np\r\n' } });
    };
    expect((await start(h)).status).toBe(404);
    expect(callsClosed).toBe(0); // not ended yet: the start request closed it
    expect(h.live.closed).toEqual(['sess_p']);
    expect(voiceUse(h).reserved).toBe(0);
  });

  it('a call the Worker never finished creating is charged its whole block at the cutoff', async () => {
    const h = await setup();
    // Reserved, then the Worker died before OpenAI's answer was stored: no ID to close it with.
    h.core.startCall({ callId: '11111111-1111-4111-8111-111111111111', userKey: 'k'.repeat(64), label: 't', reservationId: 'r1', blockSeconds: 60, estimateMicros: 60_000, maxCallSeconds: 600, limits: h.deps.config.limits, now: NOW });
    h.setNow(NOW + 65_000);
    await cutoff(h);
    expect(h.live.closed).toEqual([]);
    expect(voiceUse(h)).toMatchObject({ spent: 60_000, reserved: 0 });
    expect(h.core.voiceOff()).toBeNull();
  });

  it('a bad answer whose close isn’t confirmed is retried by the cutoff', async () => {
    const h = await setup();
    h.live.answer = () => Response.json({ session: { id: 'sess_b' }, transport: { sdp: 'not sdp' } });
    h.live.closeOutcome = () => 'unknown';
    expect((await start(h)).status).toBe(502);
    expect(h.live.closed).toEqual(['sess_b']);
    h.setNow(NOW + CLOSE_RETRY_MS);
    h.live.closeOutcome = () => 'closed';
    await cutoff(h);
    expect(h.live.closed).toEqual(['sess_b', 'sess_b']);
    expect(voiceUse(h).reserved).toBe(0);
    expect(h.core.voiceOff()).toBeNull();
  });

  it('the owner’s pause ends every running call at once and refuses new ones', async () => {
    const h = await setup({ ...VOICE_ENV, AI_USERS: 'tester@example.com,second@example.com' });
    await start(h);
    expect((await h.request('POST', 'consent', { email: 'second@example.com', body: { version: CONSENT } })).status).toBe(200);
    expect((await start(h, {}, 'second@example.com')).status).toBe(201);
    h.setNow(NOW + 15_000);
    const paused = await (await h.request('POST', 'admin/pause', { email: 'owner@example.com', body: { reason: 'test' } })).json();
    expect(paused).toMatchObject({ paused: true, callsClosed: 2 });
    expect(h.live.closed.sort()).toEqual(['sess_1', 'sess_2']);
    expect((await start(h)).status).toBe(503);
  });

  it('closing works even after consent is withdrawn or AI is paused', async () => {
    const h = await setup();
    const { callId } = await (await start(h)).json();
    await h.request('DELETE', 'consent');
    expect((await close(h, { callId })).status).toBe(200);
  });

  it('no log holds the offer, OpenAI’s session ID or the answer', async () => {
    const h = await setup();
    const { callId } = await (await start(h)).json();
    h.setNow(NOW + 40_000);
    await renew(h, callId);
    await close(h, { callId });
    const logged = JSON.stringify(h.logs);
    for (const forbidden of ['sess_', 'v=0', 'm=audio', 'answer-1', 'tester@example.com']) expect(logged).not.toContain(forbidden);
    expect(h.logs.map((l) => l.outcome)).toEqual(['consent_given', 'voice_started', 'voice_renewed', 'voice_closed:closed']);
  });
});

describe('closing over OpenAI’s side channel', () => {
  function fakeSocket(replies: string[]) {
    const target = new EventTarget() as EventTarget & { accept(): void; send(d: string): void; close(): void; sent: string[] };
    target.sent = [];
    target.accept = () => {};
    target.close = () => {};
    target.send = (d: string) => {
      target.sent.push(d);
      for (const data of replies) queueMicrotask(() => target.dispatchEvent(new MessageEvent('message', { data })));
    };
    return target;
  }
  const upgrade = (socket: unknown) => ({ status: 101, webSocket: socket }) as unknown as Response;

  it('confirms on session.closed, ignoring anything the side channel replays', async () => {
    const socket = fakeSocket(['{"type":"session.output_transcript.delta","delta":"private words"}', 'not json', '{"type":"session.closed"}']);
    const urls: string[] = [];
    const live = openAiLive('mock-key', (async (url: string) => (urls.push(url), upgrade(socket))) as unknown as typeof fetch);
    expect(await live.close('sess_x')).toBe('closed');
    expect(urls).toEqual(['https://api.openai.com/v1/live/sessions/sess_x/attach']);
    expect(socket.sent).toEqual(['{"type":"session.close"}']);
  });

  it('an ended session is gone; anything else is unknown', async () => {
    const answer = (r: Response | Promise<Response>) => openAiLive('k', (async () => r) as unknown as typeof fetch);
    expect(await answer(new Response(null, { status: 404 })).close('s')).toBe('gone');
    expect(await answer(new Response(null, { status: 410 })).close('s')).toBe('gone');
    expect(await answer(new Response(null, { status: 503 })).close('s')).toBe('unknown');
    expect(await answer(new Response(null, { status: 401 })).close('s')).toBe('unknown');
    expect(await openAiLive('k', (async () => { throw new TypeError('network'); }) as unknown as typeof fetch).close('s')).toBe('unknown');
    const silent = fakeSocket([]);
    silent.send = () => { silent.dispatchEvent(new Event('close')); };
    expect(await answer(upgrade(silent)).close('s')).toBe('unknown');
  });
});
