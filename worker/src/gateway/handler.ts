// The gateway's HTTP routes under /api/ai (contract §3–§7, §10).
//
// Order of checks for a chat call: origin, identity (Cloudflare Access), AI list, configured,
// consent, request shape, signatures and tool rounds, real records, then reserve (pause, rate,
// allowances, total budget) and only then the provider. Logs carry codes and numbers only.

import { checkedCall, parseArguments } from '../../../src/ai/assistant/tools';
import { PROVIDER_TIMEOUT_MS, type GatewayConfig } from './config';
import { costMicros, readUsage, reservationMicros } from './cost';
import { accessToken, verifyAccess, type AccessKeys, type Identity } from './identity';
import type { Allowance, BeginResult, FinishResult, GatewayLimits, PauseState } from './ledger';
import { outputText, providerBody, providerErrorCode, readProviderStream, type Provider } from './openai';
import { parseChatRequest, verifyConversation } from './request';
import type { ItemSigner } from './sign';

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
  outputTokens?: number;
  reservedMicros?: number;
  costMicros?: number;
}

export interface GatewayDeps {
  config: GatewayConfig;
  ledger: GatewayLedgerApi;
  keys: AccessKeys | null;
  signer: ItemSigner;
  provider: Provider;
  now: () => number;
  uuid: () => string;
  waitUntil: (work: Promise<unknown>) => void;
  log: (entry: LogEntry) => void;
}

export const CONTRACT_VERSION = 1;

const MESSAGES: Record<string, string> = {
  not_signed_in: 'Sign in to use StockPilot’s AI.',
  not_allowed: 'AI isn’t turned on for your account.',
  consent_required: 'Please read and accept how StockPilot’s AI uses your messages first.',
  origin_not_allowed: 'This request came from somewhere StockPilot doesn’t accept.',
  real_records_not_allowed: 'AI can only use demo or practice records for now.',
  invalid_request: 'StockPilot couldn’t read that request. Please try again.',
  request_too_large: 'This conversation is too long. Start a new chat.',
  tool_rounds_exceeded: 'That took too many steps. Try asking in a simpler way.',
  rate_limited: 'You’re sending messages quickly. Wait a moment and try again.',
  daily_allowance_used: 'You’ve used today’s AI allowance. It resets tomorrow.',
  monthly_allowance_used: 'You’ve used this month’s AI allowance.',
  voice_allowance_used: 'You’ve used your voice minutes for now.',
  paused: 'AI is paused for now. Everything else in StockPilot still works.',
  budget_exhausted: 'AI is unavailable for the rest of the period. Everything else still works.',
  not_configured: 'AI isn’t available yet. Everything else in StockPilot still works.',
  ai_error: 'The AI service had a problem. Nothing was saved. Try again.',
  provider_spend_cap: 'The AI service is unavailable for now. Nothing was saved.',
  ai_timeout: 'The AI took too long to answer. Nothing was saved. Try again.',
  not_found: 'Not found.',
};

const STATUS: Record<string, number> = {
  not_signed_in: 401, not_allowed: 403, consent_required: 403, origin_not_allowed: 403, real_records_not_allowed: 409,
  invalid_request: 400, request_too_large: 413, tool_rounds_exceeded: 422, rate_limited: 429, daily_allowance_used: 429,
  monthly_allowance_used: 429, voice_allowance_used: 429, paused: 503, budget_exhausted: 503, not_configured: 503,
  ai_error: 502, provider_spend_cap: 502, ai_timeout: 504, not_found: 404,
};

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
}

function failure(code: string, extra: { retryAfterSeconds?: number; detail?: string } = {}): Response {
  const response = json(STATUS[code] ?? 400, { error: { code, message: MESSAGES[code] ?? MESSAGES.invalid_request, ...extra } });
  if (extra.retryAfterSeconds) response.headers.set('Retry-After', String(extra.retryAfterSeconds));
  return response;
}

async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export async function handleGateway(request: Request, deps: GatewayDeps): Promise<Response> {
  const url = new URL(request.url);
  const route = request.method + ' ' + url.pathname.replace(/^\/api\/ai/, '');
  const requestId = deps.uuid();
  const log = (entry: Omit<LogEntry, 'requestId' | 'route'>) => deps.log({ requestId, route, ...entry });
  const { config } = deps;

  const known = ['GET /status', 'POST /consent', 'DELETE /consent', 'POST /chat', 'GET /admin/usage', 'POST /admin/pause', 'POST /admin/resume'];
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
    default:
      return chat(request, deps, me, (entry) => log({ user, ...entry }));
  }
}

async function statusBody(deps: GatewayDeps, me: Identity, reason: string | null) {
  const { config } = deps;
  const now = deps.now();
  const enabled = reason === null;
  return {
    contractVersion: CONTRACT_VERSION,
    enabled,
    reason,
    features: { chat: enabled, voice: false, attachments: false },
    realRecords: config.allowRealRecords,
    consent: { required: config.consentVersion, given: await deps.ledger.consentOf(me.userKey) },
    user: { label: me.label },
    allowance: await deps.ledger.allowance(me.userKey, config.limits, now),
    limits: config.request,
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
    return json(200, await deps.ledger.resume());
  }
  const body = await readBody(request, 1024);
  let reason = '';
  try {
    reason = String((JSON.parse(body || '{}') as { reason?: unknown }).reason ?? '').slice(0, 200);
  } catch {
    /* an empty reason is fine */
  }
  log('admin_pause');
  return json(200, await deps.ledger.pause(reason, now));
}

async function chat(request: Request, deps: GatewayDeps, me: Identity, log: (entry: Omit<LogEntry, 'requestId' | 'route'>) => void): Promise<Response> {
  const { config } = deps;
  if (!config.ready || !config.price) {
    log({ outcome: 'not_configured' });
    return failure('not_configured');
  }
  const consent = request.headers.get('X-StockPilot-Consent');
  if (consent !== config.consentVersion || (await deps.ledger.consentOf(me.userKey)) !== config.consentVersion) {
    log({ outcome: 'consent_required' });
    return failure('consent_required');
  }
  const body = await readBody(request, config.request.maxRequestBytes);
  if (body === null) {
    log({ outcome: 'request_too_large' });
    return failure('request_too_large');
  }
  const parsed = parseChatRequest(body, config.request);
  if (!parsed.ok) {
    log({ outcome: parsed.code });
    return failure(parsed.code, { detail: parsed.detail });
  }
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
      log({ outcome, model: config.model, rounds: verified.rounds, toolCalls, invalidToolCalls: invalid, inputTokens: settled.usage?.inputTokens, outputTokens: settled.usage?.outputTokens, reservedMicros: reserve, costMicros: settled.actual });
      await writer.close().catch(() => {});
    }
  })();
  deps.waitUntil(work);
  return new Response(readable, { status: 200, headers: { ...HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8' } });
}
