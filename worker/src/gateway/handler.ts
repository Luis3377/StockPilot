// The gateway's HTTP routes under /api/ai (contract §3–§7, §10).
//
// Order of checks for a chat call: origin, identity (Cloudflare Access), AI list, configured,
// consent, request shape, signatures and tool rounds, real records, then reserve (pause, rate,
// allowances, total budget) and only then the provider. Logs carry codes and numbers only.

import { checkedCall, parseArguments } from '../../../src/ai/assistant/tools';
import { extractBody, extractReservation, parseExtractRequest, readAnswer } from './attachments';
import { ATTACHMENT_MAX_BODY_BYTES, ATTACHMENT_TIMEOUT_MS, PROVIDER_TIMEOUT_MS, type GatewayConfig } from './config';
import { costMicros, readUsage, reservationMicros, type Usage } from './cost';
import { accessToken, verifyAccess, type AccessKeys, type Identity } from './identity';
import type { Allowance, BeginResult, CallResult, CallRow, CloseOutcome, FinishResult, GatewayLimits, PauseState } from './ledger';
import type { LiveUpstream } from './voice';
import { closeAllCalls, voiceClose, voiceRenew, voiceStart } from './voiceRoutes';
import { outputText, providerBody, providerErrorCode, readProviderStream, type Provider } from './openai';
import { parseChatRequest, verifyConversation } from './request';
import { userScopeFor } from './continuity';
import type { ItemSigner } from './sign';
import { HEADERS, MESSAGES, failure, json, readBody } from './http';

/** The ledger as the Durable Object stub exposes it: every call async, run one at a time. */
export interface GatewayLedgerApi {
  begin(args: { userKey: string; label: string; reservationId: string; feature: 'chat' | 'voice' | 'attachment'; estimateMicros: number; seconds?: number; newTurn?: boolean; limits: GatewayLimits; now: number }): Promise<BeginResult>;
  finish(args: { reservationId: string; actualMicros: number; usedSeconds?: number; now: number }): Promise<FinishResult>;
  allowance(userKey: string, limits: GatewayLimits, now: number): Promise<Allowance>;
  budgetExhausted(limits: GatewayLimits, now: number): Promise<boolean>;
  pauseState(): Promise<PauseState>;
  pause(reason: string, now: number): Promise<PauseState>;
  resume(): Promise<PauseState>;
  setConsent(userKey: string, label: string, version: string, now: number): Promise<void>;
  withdrawConsent(userKey: string): Promise<void>;
  consentOf(userKey: string): Promise<string | null>;
  report(limits: GatewayLimits, now: number): Promise<unknown>;
  // Live voice (contract §9). In the Durable Object, each change also reschedules the cutoff alarm.
  startCall(args: { callId: string; userKey: string; label: string; reservationId: string; blockSeconds: number; estimateMicros: number; maxCallSeconds: number; limits: GatewayLimits; now: number }): Promise<CallResult>;
  armCall(callId: string, upstreamId: string): Promise<'live' | 'closing' | 'gone'>;
  renewCall(args: { callId: string; userKey: string; blockSeconds: number; estimateMicros: number; limits: GatewayLimits; now: number }): Promise<CallResult>;
  claimClose(userKey: string, callId: string | null): Promise<CallRow | null>;
  endCall(args: { callId: string; outcome: CloseOutcome; endedAt: number; microsPerSecond: number; now: number }): Promise<{ ended: boolean; usedSeconds: number; chargedMicros: number; voiceOff: boolean }>;
  dueCalls(now: number): Promise<CallRow[]>;
  activeCalls(): Promise<CallRow[]>;
  voiceOff(): Promise<string | null>;
}

/** One line per request: never content, tool arguments or results, or an email address. */
export interface LogEntry {
  requestId: string;
  route: string;
  outcome: string;
  user?: string;
  model?: string;
  rounds?: number;
  toolCalls?: number;
  invalidToolCalls?: number;
  inputTokens?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  reservedMicros?: number;
  costMicros?: number;
  /** Attachments: how many images, lines read, fields replaced as unreadable and lines past the limit. */
  pages?: number;
  items?: number;
  fieldsReplaced?: number;
  itemsOmitted?: number;
  /** Chat: quote entries (contract §12) and their bytes. Never the quoted words, labels or draft IDs. */
  quotes?: number;
  quoteBytes?: number;
}

/** The usage report's token counts for the log line (no usage report: none). */
function tokens(u: Usage | null | undefined): Pick<LogEntry, 'inputTokens' | 'cachedTokens' | 'cacheWriteTokens' | 'outputTokens' | 'reasoningTokens'> {
  return u ? { inputTokens: u.inputTokens, cachedTokens: u.cachedTokens, cacheWriteTokens: u.cacheWriteTokens, outputTokens: u.outputTokens, reasoningTokens: u.reasoningTokens } : {};
}

export interface GatewayDeps {
  config: GatewayConfig;
  ledger: GatewayLedgerApi;
  keys: AccessKeys | null;
  signer: ItemSigner;
  provider: Provider;
  live: LiveUpstream;
  now: () => number;
  uuid: () => string;
  waitUntil: (work: Promise<unknown>) => void;
  log: (entry: LogEntry) => void;
}

export const CONTRACT_VERSION = 1;

export async function handleGateway(request: Request, deps: GatewayDeps): Promise<Response> {
  const url = new URL(request.url);
  const route = request.method + ' ' + url.pathname.replace(/^\/api\/ai/, '');
  const requestId = deps.uuid();
  const log = (entry: Omit<LogEntry, 'requestId' | 'route'>) => deps.log({ requestId, route, ...entry });
  const { config } = deps;

  const known = ['GET /status', 'POST /consent', 'DELETE /consent', 'POST /chat', 'POST /attachments/extract', 'POST /voice/session', 'POST /voice/renew', 'POST /voice/close',
    'GET /admin/usage', 'POST /admin/pause', 'POST /admin/resume'];
  if (!known.includes(route) || url.search) return failure('not_found');

  // Same-origin only. A browser always sends Origin on POST and DELETE.
  const appOrigin = config.origin ?? url.origin;
  const origin = request.headers.get('Origin');
  if ((origin !== null && origin !== appOrigin) || (request.method !== 'GET' && origin === null) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    log({ outcome: 'origin_not_allowed' });
    return failure('origin_not_allowed');
  }

  if (!config.access || !deps.keys) {
    log({ outcome: 'not_configured' });
    return failure('not_configured');
  }
  const verified = await verifyAccess(accessToken(request.headers), config.access, deps.keys, config.pepper, deps.now());
  if (!verified.ok) {
    log({ outcome: 'not_signed_in:' + verified.error });
    return failure(verified.error === 'keys_unavailable' ? 'not_configured' : 'not_signed_in');
  }
  const me = verified.identity;
  const user = me.userKey.slice(0, 12);
  const owner = config.owners.has(me.email);

  if (route.startsWith('GET /admin') || route.startsWith('POST /admin')) {
    if (!owner) return failure('not_found');
    return admin(route, request, deps, (outcome) => log({ outcome, user }));
  }
  if (!config.users.has(me.email)) {
    log({ outcome: 'not_allowed', user });
    return route === 'GET /status' ? json(200, await statusBody(deps, me, 'not_allowed')) : failure('not_allowed');
  }

  switch (route) {
    case 'GET /status': {
      const reason = !config.ready ? 'not_configured' : (await deps.ledger.pauseState()).paused ? 'paused' : (await deps.ledger.budgetExhausted(config.limits, deps.now())) ? 'budget_exhausted' : null;
      log({ outcome: reason ?? 'ok', user });
      return json(200, await statusBody(deps, me, reason));
    }
    case 'POST /consent': {
      const body = await readBody(request, 1024);
      let version: unknown = null;
      try {
        version = body ? (JSON.parse(body) as { version?: unknown }).version : null;
      } catch {
        /* refused below */
      }
      if (version !== config.consentVersion) {
        log({ outcome: 'invalid_request', user });
        return failure('invalid_request', { detail: 'unknown consent version' });
      }
      await deps.ledger.setConsent(me.userKey, me.label, config.consentVersion, deps.now());
      log({ outcome: 'consent_given', user });
      return json(200, { given: config.consentVersion });
    }
    case 'DELETE /consent':
      await deps.ledger.withdrawConsent(me.userKey);
      log({ outcome: 'consent_withdrawn', user });
      return json(200, { given: null });
    case 'POST /voice/close':
      // Closing is always allowed, even with AI paused or consent withdrawn.
      return voiceClose(request, deps, me, (entry) => log({ user, ...entry }));
    case 'POST /voice/session':
    case 'POST /voice/renew': {
      const refused = await voiceGate(request, deps, me);
      if (refused) {
        log({ outcome: refused, user });
        return failure(refused);
      }
      return (route === 'POST /voice/session' ? voiceStart : voiceRenew)(request, deps, me, (entry) => log({ user, ...entry }));
    }
    case 'POST /attachments/extract':
      return extract(request, deps, me, (entry) => log({ user, ...entry }));
    default:
      return chat(request, deps, me, (entry) => log({ user, ...entry }));
  }
}

async function consentGiven(request: Request, deps: GatewayDeps, me: Identity) {
  const v = deps.config.consentVersion;
  return request.headers.get('X-StockPilot-Consent') === v && (await deps.ledger.consentOf(me.userKey)) === v;
}

/** Why a voice start or renewal is refused before the ledger is asked, or null. */
async function voiceGate(request: Request, deps: GatewayDeps, me: Identity): Promise<string | null> {
  if (!deps.config.voice.ready) return 'not_configured';
  if (await deps.ledger.voiceOff()) return 'voice_off';
  if (!(await consentGiven(request, deps, me))) return 'consent_required';
  return null;
}

async function statusBody(deps: GatewayDeps, me: Identity, reason: string | null) {
  const { config } = deps;
  const now = deps.now();
  const enabled = reason === null;
  const voiceOff = await deps.ledger.voiceOff();
  const voice = config.voice.ready && !voiceOff;
  return {
    contractVersion: CONTRACT_VERSION,
    enabled,
    reason,
    features: { chat: enabled, voice: enabled && voice, attachments: enabled && config.attachments.ready, continuity: enabled && config.continuity },
    voiceReason: !config.voice.ready ? 'not_configured' : voiceOff ? 'close_unconfirmed' : null,
    realRecords: config.allowRealRecords,
    consent: { required: config.consentVersion, given: await deps.ledger.consentOf(me.userKey) },
    user: { label: me.label },
    // Tags saved chats as this person's (contract §12.5). Issued here only, never accepted.
    userScope: await userScopeFor(me.email, config.pepper),
    allowance: await deps.ledger.allowance(me.userKey, config.limits, now),
    limits: {
      ...config.request,
      voice: { blockSeconds: config.voice.blockSeconds, maxCallSeconds: config.voice.maxCallSeconds },
      attachments: (({ maxPages, maxPhotos, maxSide, maxImageBytes, maxTotalBytes, mediaTypes, documentsPerDay }) => ({ maxPages, maxPhotos, maxSide, maxImageBytes, maxTotalBytes, mediaTypes, documentsPerDay }))(config.attachments),
    },
  };
}

async function admin(route: string, request: Request, deps: GatewayDeps, log: (outcome: string) => void): Promise<Response> {
  const now = deps.now();
  if (route === 'GET /admin/usage') {
    log('admin_usage');
    return json(200, { ready: deps.config.ready, problems: deps.config.problems, model: deps.config.model, ...(await deps.ledger.report(deps.config.limits, now) as object) });
  }
  if (route === 'POST /admin/resume') {
    log('admin_resume');
    return json(200, { ...(await deps.ledger.resume()), voiceOff: await deps.ledger.voiceOff() });
  }
  const body = await readBody(request, 1024);
  let reason = '';
  try {
    reason = String((JSON.parse(body || '{}') as { reason?: unknown }).reason ?? '').slice(0, 200);
  } catch {
    /* an empty reason is fine */
  }
  log('admin_pause');
  const paused = await deps.ledger.pause(reason, now);
  // The pause also ends every running voice call at once (contract §9.6).
  const callsClosed = await closeAllCalls(deps.ledger, deps.live, deps.config.voice.microsPerSecond, deps.now);
  return json(200, { ...paused, callsClosed });
}

async function chat(request: Request, deps: GatewayDeps, me: Identity, log: (entry: Omit<LogEntry, 'requestId' | 'route'>) => void): Promise<Response> {
  const { config } = deps;
  if (!config.ready || !config.price) {
    log({ outcome: 'not_configured' });
    return failure('not_configured');
  }
  if (!(await consentGiven(request, deps, me))) {
    log({ outcome: 'consent_required' });
    return failure('consent_required');
  }
  const body = await readBody(request, config.request.maxRequestBytes);
  if (body === null) {
    log({ outcome: 'request_too_large' });
    return failure('request_too_large');
  }
  const parsed = parseChatRequest(body, config.request, { continuity: config.continuity });
  if (!parsed.ok) {
    log({ outcome: parsed.detail === 'continuity_off' || parsed.detail === 'quote' ? parsed.code + ':' + parsed.detail : parsed.code });
    return failure(parsed.code, { detail: parsed.detail });
  }
  const quoteLog = parsed.request.quotes ? { quotes: parsed.request.quotes, quoteBytes: parsed.request.quoteBytes } : {};
  const verified = await verifyConversation(parsed.request, me.userKey, deps.signer, config.request);
  if (!verified.ok) {
    log({ outcome: verified.code + (verified.detail === 'bad_signature' ? ':bad_signature' : '') });
    return failure(verified.code, { detail: verified.detail });
  }
  if (parsed.request.context.dataset === 'real' && !config.allowRealRecords) {
    log({ outcome: 'real_records_not_allowed' });
    return failure('real_records_not_allowed');
  }

  const upstreamBody = providerBody(config, parsed.request.entries, parsed.request.context);
  const reserve = reservationMicros(config.price, upstreamBody, parsed.request.entries.length, config.maxOutputTokens);
  const reservationId = deps.uuid();
  // A later round of the same question ends with results for calls the server signed (checked
  // above), so it isn't a new question. The browser's turnId alone decides nothing.
  const newTurn = parsed.request.entries[parsed.request.entries.length - 1].type === 'message';
  const begun = await deps.ledger.begin({ userKey: me.userKey, label: me.label, reservationId, feature: 'chat', estimateMicros: reserve, newTurn, limits: config.limits, now: deps.now() });
  if (!begun.ok) {
    log({ outcome: begun.error, rounds: verified.rounds });
    return failure(begun.error, { retryAfterSeconds: begun.retryAfterSeconds });
  }

  const price = config.price;
  const settle = async (usage: unknown, fallbackMicros: number) => {
    const u = readUsage(usage);
    const actual = u ? costMicros(price, u) : fallbackMicros;
    await deps.ledger.finish({ reservationId, actualMicros: actual, now: deps.now() });
    return { usage: u, actual };
  };

  const upstream = new AbortController();
  const timer = setTimeout(() => upstream.abort('timeout'), PROVIDER_TIMEOUT_MS);
  // Stop pressed or page closed: stop OpenAI at once and settle while the Worker still runs
  // (waitUntil work is cancelled 30 s after a disconnect). Needs `enable_request_signal` before
  // compatibility date 2026-11-17 (wrangler.gateway.toml). If the Worker is cut short anyway, the
  // ledger charges the unsettled reservation in full after RESERVATION_TTL_MS.
  if (request.signal?.aborted) upstream.abort('client');
  request.signal?.addEventListener?.('abort', () => upstream.abort('client'));
  let response: Response;
  try {
    response = await deps.provider(upstreamBody, upstream.signal);
  } catch {
    clearTimeout(timer);
    const timedOut = upstream.signal.reason === 'timeout';
    // No answer, so no usage report: whether anything was generated is unknown, so the whole
    // reservation is charged (never undercharge).
    await settle(null, reserve);
    log({ outcome: timedOut ? 'ai_timeout' : 'ai_error', model: config.model, reservedMicros: reserve, costMicros: reserve });
    return failure(timedOut ? 'ai_timeout' : 'ai_error');
  }
  if (!response.ok || !response.body || !(response.headers.get('Content-Type') ?? '').startsWith('text/event-stream')) {
    clearTimeout(timer);
    const error = await response.json().catch(() => null);
    const code = response.ok ? 'ai_error' : providerErrorCode(response.status, error);
    await settle(null, 0); // The provider refused it with an error status: nothing was generated or billed.
    log({ outcome: code + ':' + response.status, model: config.model, reservedMicros: reserve, costMicros: 0 });
    return failure(code);
  }

  // From here on the answer streams; errors arrive as an `error` event.
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let clientGone = false;
  const send = async (event: string, data: unknown) => {
    if (clientGone) return;
    try {
      await writer.write(encoder.encode('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'));
    } catch {
      clientGone = true;
      upstream.abort('client');
    }
  };
  const providerStream = response.body;

  const work = (async () => {
    let outcome = 'ok';
    let toolCalls = 0;
    let invalid = 0;
    let settled: { usage: ReturnType<typeof readUsage>; actual: number } | null = null;
    try {
      await send('meta', { requestId: reservationId, model: config.model, reservedMicros: reserve });
      const result = await readProviderStream(providerStream, (text) => send('text.delta', { text }));
      if (result.status === 'failed') {
        const timedOut = upstream.signal.reason === 'timeout';
        outcome = timedOut ? 'ai_timeout' : upstream.signal.reason === 'client' ? 'client_closed' : providerErrorCode(0, { error: { code: result.error?.code } });
        settled = await settle(result.usage, reserve);
        await send('error', { code: outcome === 'client_closed' ? 'ai_error' : outcome, message: MESSAGES[outcome] ?? MESSAGES.ai_error });
        return;
      }
      if (!result.sawText) {
        const text = outputText(result.output);
        if (text) await send('text.delta', { text });
      }
      // An incomplete round may hold a cut-off item; replaying it could break the conversation, so
      // it leaves nothing to append and relays no tool calls (contract §5.2).
      const complete = result.status === 'completed';
      const calls = complete ? result.output.filter((i) => i.type === 'function_call') : [];
      for (const call of calls) {
        const args = parseArguments(typeof call.arguments === 'string' ? call.arguments : '');
        toolCalls++;
        if (!checkedCall(String(call.name), args)) invalid++;
        await send('tool_call', { call_id: call.call_id, name: call.name, arguments: args });
      }
      const items = [];
      if (complete) for (const item of result.output) items.push({ type: 'server_item', sig: await deps.signer.sign(me.userKey, item), item });
      await send('state', { items });
      settled = await settle(result.usage, reserve);
      const allowance = await deps.ledger.allowance(me.userKey, config.limits, deps.now());
      await send('usage', { inputTokens: settled.usage?.inputTokens ?? null, outputTokens: settled.usage?.outputTokens ?? null, costMicros: settled.actual, allowance: { day: allowance.day, month: allowance.month } });
      if (!complete) {
        outcome = 'incomplete:' + result.reason;
        await send('done', { status: 'incomplete', reason: result.reason });
      } else {
        await send('done', { status: calls.length ? 'requires_tool_results' : 'completed' });
      }
    } catch {
      outcome = upstream.signal.reason === 'timeout' ? 'ai_timeout' : clientGone || upstream.signal.reason === 'client' ? 'client_closed' : 'ai_error';
      if (!settled) settled = await settle(null, reserve);
      await send('error', { code: outcome === 'ai_timeout' ? 'ai_timeout' : 'ai_error', message: MESSAGES[outcome === 'ai_timeout' ? 'ai_timeout' : 'ai_error'] });
    } finally {
      clearTimeout(timer);
      if (!settled) settled = await settle(null, reserve);
      log({ outcome, model: config.model, rounds: verified.rounds, toolCalls, invalidToolCalls: invalid, ...tokens(settled.usage), reservedMicros: reserve, costMicros: settled.actual, ...quoteLog });
      await writer.close().catch(() => {});
    }
  })();
  deps.waitUntil(work);
  return new Response(readable, { status: 200, headers: { ...HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

/**
 * Reads a purchase document or item photos (ATTACHMENTS.md §5). One JSON answer, not a stream.
 * Checks in order: configured, consent, body size, shape and every image, real records, then the
 * reservation (pause, pace, documents today, allowances, budget) and only then OpenAI.
 */
async function extract(request: Request, deps: GatewayDeps, me: Identity, log: (entry: Omit<LogEntry, 'requestId' | 'route'>) => void): Promise<Response> {
  const { config } = deps;
  if (!config.ready || !config.price || !config.attachments.ready) {
    log({ outcome: 'not_configured' });
    return failure('not_configured');
  }
  if (!(await consentGiven(request, deps, me))) {
    log({ outcome: 'consent_required' });
    return failure('consent_required');
  }
  const body = await readBody(request, ATTACHMENT_MAX_BODY_BYTES);
  if (body === null) {
    log({ outcome: 'request_too_large' });
    return failure('request_too_large');
  }
  const parsed = parseExtractRequest(body, config.attachments);
  if (!parsed.ok) {
    log({ outcome: parsed.code });
    return failure(parsed.code, { detail: parsed.detail });
  }
  const req = parsed.request;
  const pages = req.pages.length;
  if (req.context.dataset !== 'demo') {
    log({ outcome: 'real_records_not_allowed', pages });
    return failure('real_records_not_allowed');
  }

  const price = config.price;
  const reserve = extractReservation(price, config.attachments, req, extractBody(config, req, false));
  const reservationId = deps.uuid();
  const begun = await deps.ledger.begin({ userKey: me.userKey, label: me.label, reservationId, feature: 'attachment', estimateMicros: reserve, newTurn: true, limits: config.limits, now: deps.now() });
  if (!begun.ok) {
    log({ outcome: begun.error, pages });
    return failure(begun.error, { retryAfterSeconds: begun.retryAfterSeconds });
  }
  const settle = async (usage: unknown, fallbackMicros: number) => {
    const u = readUsage(usage);
    const actual = u ? costMicros(price, u) : fallbackMicros;
    await deps.ledger.finish({ reservationId, actualMicros: actual, now: deps.now() });
    return { usage: u, actual };
  };
  const done = (outcome: string, s: { usage: ReturnType<typeof readUsage>; actual: number }, extra: Partial<LogEntry> = {}) =>
    log({ outcome, model: config.model, pages, ...tokens(s.usage), reservedMicros: reserve, costMicros: s.actual, ...extra });

  const upstream = new AbortController();
  const timer = setTimeout(() => upstream.abort('timeout'), ATTACHMENT_TIMEOUT_MS);
  if (request.signal?.aborted) upstream.abort('client');
  request.signal?.addEventListener?.('abort', () => upstream.abort('client'));
  let answer: unknown = null;
  try {
    const response = await deps.provider(extractBody(config, req), upstream.signal, 'application/json');
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      const code = providerErrorCode(response.status, error);
      done(code + ':' + response.status, await settle(null, 0)); // Refused with an error status: nothing was generated or billed.
      return failure(code);
    }
    const text = await readBody(response, 4 * 1024 * 1024);
    answer = text === null ? null : JSON.parse(text);
  } catch {
    // No readable answer, so no usage report: charge the whole reservation (never undercharge).
    const timedOut = upstream.signal.reason === 'timeout';
    done(timedOut ? 'ai_timeout' : upstream.signal.reason === 'client' ? 'client_closed' : 'ai_error', await settle(null, reserve));
    return failure(timedOut ? 'ai_timeout' : 'ai_error');
  } finally {
    clearTimeout(timer);
  }
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
    done('ai_error:not_an_object', await settle(null, reserve));
    return failure('ai_error');
  }
  const record = answer as Record<string, unknown>;
  const settled = await settle(record.usage, reserve);
  const read = readAnswer(record, req.purpose, pages);
  if (!read.ok) {
    done('ai_error:' + read.reason, settled);
    return failure('ai_error');
  }
  done('ok', settled, { items: read.items, fieldsReplaced: read.fieldsReplaced, itemsOmitted: read.itemsOmitted });
  const allowance = await deps.ledger.allowance(me.userKey, config.limits, deps.now());
  return json(200, {
    requestId: req.requestId,
    model: config.model,
    document: read.document,
    notes: { fieldsReplaced: read.fieldsReplaced, itemsOmitted: read.itemsOmitted },
    usage: { inputTokens: settled.usage?.inputTokens ?? null, outputTokens: settled.usage?.outputTokens ?? null, costMicros: settled.actual, allowance: { day: allowance.day, month: allowance.month, documents: allowance.documents } },
  });
}
