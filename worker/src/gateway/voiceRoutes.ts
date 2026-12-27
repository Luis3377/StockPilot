// The live voice routes (contract §9.2–§9.4): start, renew, close, and the server's cutoff.
// The gateway never sees audio, captions or tool results; it creates the call, reserves its time
// in blocks and makes sure it ends.

import { MAX_OFFER_BYTES, VOICE_CREATE_TIMEOUT_MS } from './config';
import type { GatewayDeps, GatewayLedgerApi, LogEntry } from './handler';
import { failure, json, readBody } from './http';
import type { Identity } from './identity';
import type { CallResult, CloseOutcome } from './ledger';
import { parseContext } from './request';
import { liveSessionBody, validOffer, type LiveUpstream } from './voice';

type Log = (entry: Omit<LogEntry, 'requestId' | 'route'>) => void;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const SESSION_ID = /^[A-Za-z0-9_-]{1,256}$/;
const CALL_ID = /^[0-9a-f-]{36}$/;

function callFailure(r: Extract<CallResult, { ok: false }>) {
  return failure(r.error, { retryAfterSeconds: r.retryAfterSeconds });
}

function block(r: Extract<CallResult, { ok: true }>) {
  return { seconds: r.blockSeconds, endsAt: new Date(r.endsAt).toISOString() };
}

async function jsonBody(request: Request, max: number): Promise<Record<string, unknown> | null> {
  const text = await readBody(request, max);
  if (text === null) return null;
  try {
    const v = JSON.parse(text || '{}');
    return isObject(v) ? v : null;
  } catch {
    return null;
  }
}

export async function voiceStart(request: Request, deps: GatewayDeps, me: Identity, log: Log): Promise<Response> {
  const { config } = deps;
  const body = await jsonBody(request, MAX_OFFER_BYTES);
  if (!body || Object.keys(body).length !== 2 || !validOffer(body.offer)) {
    log({ outcome: 'invalid_request:offer' });
    return failure('invalid_request', { detail: 'offer' });
  }
  const context = parseContext(body.context);
  if (!context) {
    log({ outcome: 'invalid_request' });
    return failure('invalid_request', { detail: 'context is malformed' });
  }
  if (context.dataset === 'real' && !config.allowRealRecords) {
    log({ outcome: 'real_records_not_allowed' });
    return failure('real_records_not_allowed');
  }
  const { voice } = config;
  const callId = deps.uuid();
  const started = deps.now();
  const claimed = await deps.ledger.startCall({ callId, userKey: me.userKey, label: me.label, reservationId: deps.uuid(), blockSeconds: voice.blockSeconds,
    estimateMicros: voice.blockSeconds * voice.microsPerSecond, maxCallSeconds: voice.maxCallSeconds, limits: config.limits, now: started });
  if (!claimed.ok) {
    log({ outcome: claimed.error });
    return callFailure(claimed);
  }
  const end = async (outcome: CloseOutcome, endedAt = deps.now()) =>
    deps.ledger.endCall({ callId, outcome, endedAt, microsPerSecond: voice.microsPerSecond, now: deps.now() });

  let created: Response;
  try {
    created = await deps.live.create(liveSessionBody(config, context, body.offer as string), AbortSignal.timeout(VOICE_CREATE_TIMEOUT_MS));
  } catch {
    // OpenAI may have created it, but there's no ID to close it with: charge the whole block.
    await end('charge_all');
    log({ outcome: 'voice_create_unknown', model: voice.model });
    return failure('ai_error');
  }
  if (!created.ok) {
    await end('not_created', started);
    log({ outcome: 'voice_create_refused:' + created.status, model: voice.model });
    return failure('ai_error');
  }
  const answer = (await created.json().catch(() => null)) as { session?: { id?: unknown }; transport?: { sdp?: unknown } } | null;
  const upstreamId = answer?.session?.id;
  const sdp = answer?.transport?.sdp;
  if (typeof upstreamId !== 'string' || !SESSION_ID.test(upstreamId)) {
    await end('charge_all');
    log({ outcome: 'voice_create_no_id', model: voice.model });
    return failure('ai_error');
  }
  // Store the session (its cutoff is already scheduled) before the page can connect, the owner
  // trial's rule. The ID is recorded whatever happens next, so the call can always be closed.
  const state = await deps.ledger.armCall(callId, upstreamId);
  const usable = typeof sdp === 'string' && sdp.startsWith('v=0');
  if (state !== 'live' || !usable) {
    const r = await closeCall(deps.ledger, deps.live, { callId, upstreamId }, voice.microsPerSecond, deps.now, false);
    log({ outcome: (state === 'live' ? 'voice_create_bad_answer:' : 'voice_ended_while_starting:') + r.outcome, model: voice.model });
    // Ended by the person's other tab or the owner's pause while OpenAI was creating it.
    return state === 'live' ? failure('ai_error') : failure('not_found', { detail: 'ended' });
  }
  log({ outcome: 'voice_started', model: voice.model, reservedMicros: voice.blockSeconds * voice.microsPerSecond });
  return json(201, { callId, answer: sdp, block: block(claimed), maxCallSeconds: voice.maxCallSeconds, remaining: claimed.remaining });
}

export async function voiceRenew(request: Request, deps: GatewayDeps, me: Identity, log: Log): Promise<Response> {
  const body = await jsonBody(request, 1024);
  const callId = body?.callId;
  if (typeof callId !== 'string' || !CALL_ID.test(callId) || Object.keys(body!).length !== 1) return failure('invalid_request', { detail: 'callId' });
  const { voice } = deps.config;
  const r = await deps.ledger.renewCall({ callId, userKey: me.userKey, blockSeconds: voice.blockSeconds, estimateMicros: voice.blockSeconds * voice.microsPerSecond, limits: deps.config.limits, now: deps.now() });
  log({ outcome: r.ok ? 'voice_renewed' : r.error });
  return r.ok ? json(200, { block: block(r), remaining: r.remaining }) : callFailure(r);
}

/**
 * Closes one call over the side channel and settles it. A call OpenAI is still creating has no
 * session ID yet: the start request closes it once OpenAI answers (it sees the call marked as
 * closing). Only the cutoff settles one, when its time is up and the start request never armed it
 * (the Worker died): it may exist with no way to close it, so its whole reservation is charged.
 */
export async function closeCall(ledger: GatewayLedgerApi, live: LiveUpstream, call: { callId: string; upstreamId: string | null }, microsPerSecond: number, now: () => number, cutoff: boolean) {
  if (!call.upstreamId && !cutoff) return { outcome: 'starting' as const, ended: false, usedSeconds: 0, chargedMicros: 0, voiceOff: false };
  const outcome: CloseOutcome = call.upstreamId ? await live.close(call.upstreamId) : 'charge_all';
  return { outcome, ...(await ledger.endCall({ callId: call.callId, outcome, endedAt: now(), microsPerSecond, now: now() })) };
}

export async function voiceClose(request: Request, deps: GatewayDeps, me: Identity, log: Log): Promise<Response> {
  const body = await jsonBody(request, 1024);
  const callId = body?.callId ?? null;
  if (!body || (callId !== null && (typeof callId !== 'string' || !CALL_ID.test(callId))) || Object.keys(body).length > 1) return failure('invalid_request', { detail: 'callId' });
  const call = await deps.ledger.claimClose(me.userKey, callId as string | null);
  if (!call) {
    log({ outcome: 'not_found' });
    return failure('not_found');
  }
  const r = await closeCall(deps.ledger, deps.live, call, deps.config.voice.microsPerSecond, deps.now, false);
  log({ outcome: 'voice_closed:' + r.outcome, costMicros: r.ended ? r.chargedMicros : undefined });
  // Not confirmed yet (or still being created): the server keeps closing it; the page treats it as ended.
  if (!r.ended) return json(202, { closing: true });
  const allowance = await deps.ledger.allowance(me.userKey, deps.config.limits, deps.now());
  return json(200, { usedSeconds: r.usedSeconds, chargedMicros: r.chargedMicros, allowance });
}

/** The server's cutoff (the Durable Object's alarm): closes every call whose time is up. */
export async function runCutoff(ledger: GatewayLedgerApi, live: LiveUpstream, microsPerSecond: number, now: () => number, log: (entry: LogEntry) => void) {
  for (const call of await ledger.dueCalls(now())) {
    const r = await closeCall(ledger, live, call, microsPerSecond, now, true);
    log({ requestId: call.callId, route: 'cutoff', outcome: 'voice_cutoff:' + r.outcome + (r.voiceOff ? ':voice_off' : ''), costMicros: r.ended ? r.chargedMicros : undefined });
  }
}

/** The owner's pause ends every running call at once (one still being created, as soon as it exists). */
export async function closeAllCalls(ledger: GatewayLedgerApi, live: LiveUpstream, microsPerSecond: number, now: () => number) {
  let closed = 0;
  for (const call of await ledger.activeCalls()) {
    const claimed = await ledger.claimClose(call.userKey, call.callId);
    if (claimed && (await closeCall(ledger, live, claimed, microsPerSecond, now, false)).ended) closed++;
  }
  return closed;
}
