// Shared fixtures for the gateway tests. Nothing here reaches a network: Access keys come from a
// stub fetcher and the provider is a function returning a canned stream.

import { loadGatewayConfig, type GatewayEnv } from '../src/gateway/config';
import type { GatewayDeps, GatewayLedgerApi, LogEntry } from '../src/gateway/handler';
import { AccessKeys } from '../src/gateway/identity';
import { GatewayLedgerCore } from '../src/gateway/ledger';
import type { Provider } from '../src/gateway/openai';
import type { LiveUpstream } from '../src/gateway/voice';
import { ItemSigner } from '../src/gateway/sign';
import { memorySql } from './memorySql';

export const TEAM = 'https://example-team.cloudflareaccess.com';
export const AUD = 'aud-test';
export const APP = 'https://app.example';
export const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);

/** A fully configured gateway, switched on, with example caps. */
export const ENV: GatewayEnv = {
  AI_ENABLED: 'true',
  OPENAI_API_KEY: 'sk-test-not-a-real-key',
  AI_MODEL: 'gpt-6-luna',
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  USER_KEY_PEPPER: 'p'.repeat(40),
  STATE_SIGNING_KEY: 's'.repeat(40),
  AI_USERS: 'tester@example.com',
  AI_OWNERS: 'owner@example.com',
  CONSENT_VERSION: '2027-01-v1',
  APP_ORIGIN: APP,
  AI_TOTAL_MONTH_USD: '10',
  AI_TOTAL_DAY_USD: '2',
  AI_PERSON_MONTH_USD: '3',
  AI_PERSON_DAY_USD: '0.50',
  AI_PERSON_TURNS_PER_MINUTE: '6',
  AI_PERSON_REQUESTS_PER_MINUTE: '40',
  AI_VOICE_DAY_MINUTES: '0',
  AI_VOICE_MONTH_MINUTES: '0',
};

const b64url = (bytes: Uint8Array | string) => Buffer.from(typeof bytes === 'string' ? Buffer.from(bytes) : bytes).toString('base64url');

let keyPair: Promise<{ privateKey: CryptoKey; jwk: object }> | null = null;
function teamKey() {
  keyPair ??= (async () => {
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    return { privateKey: pair.privateKey, jwk: { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256' } };
  })();
  return keyPair;
}

/** The test team's published keys, as Cloudflare serves them at /cdn-cgi/access/certs. */
export const teamKeysFetch = async () => new Response(JSON.stringify({ keys: [(await teamKey()).jwk] }), { headers: { 'Content-Type': 'application/json' } });

/** A Cloudflare Access token for this email, signed by the test team's key. */
export async function accessJwt(email: string, over: Record<string, unknown> = {}) {
  const { privateKey } = await teamKey();
  const s = Math.floor(NOW / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ aud: [AUD], email, exp: s + 3600, iat: s - 5, nbf: s - 5, iss: TEAM, type: 'app', sub: 'u', ...over }));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head + '.' + body)));
  return head + '.' + body + '.' + b64url(sig);
}

/** The ledger behind an async facade, as the Durable Object stub is. */
export function asyncGatewayLedger(core: GatewayLedgerCore): GatewayLedgerApi {
  return new Proxy({} as GatewayLedgerApi, {
    get: (_t, name: string) => async (...args: unknown[]) => (core as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args),
  });
}

export const sse = (event: string, data: unknown) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';

/** A provider stream from OpenAI-shaped events, optionally split into awkward chunks. */
export function providerStream(events: object[], chunk = 0): Response {
  const text = events.map((e) => sse((e as { type: string }).type, e)).join('');
  const bytes = new TextEncoder().encode(text);
  const size = chunk || bytes.length;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

export const usage = (input = 1200, output = 80, cached = 0) => ({ input_tokens: input, input_tokens_details: { cached_tokens: cached }, output_tokens: output, output_tokens_details: { reasoning_tokens: 20 }, total_tokens: input + output });

export const reasoning = (id = 'rs_1') => ({ type: 'reasoning', id, summary: [], encrypted_content: 'gAAAA-opaque-' + id });
export const message = (text: string, id = 'msg_1') => ({ type: 'message', id, status: 'completed', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text, annotations: [] }] });
export const functionCall = (name: string, args: object | string, callId = 'call_1') => ({ type: 'function_call', id: 'fc_' + callId, call_id: callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args), status: 'completed' });

/** OpenAI's events for a finished response with these output items. */
export function completed(output: object[], u: object | null = usage(), deltas = true) {
  const events: object[] = [{ type: 'response.created', response: { id: 'resp_1', status: 'in_progress' } }];
  for (const item of output) {
    if (deltas && (item as { type: string }).type === 'message') {
      for (const piece of ((item as ReturnType<typeof message>).content[0].text.match(/.{1,7}/gs) ?? [])) events.push({ type: 'response.output_text.delta', delta: piece });
    }
    events.push({ type: 'response.output_item.done', item });
  }
  events.push({ type: 'response.completed', response: { id: 'resp_1', status: 'completed', output, usage: u } });
  return events;
}

/** OpenAI's live sessions, faked: records what was sent and answers as told. */
export interface FakeLive extends LiveUpstream {
  created: Record<string, unknown>[];
  closed: string[];
  answer: (body: Record<string, unknown>) => Promise<Response> | Response;
  closeOutcome: (id: string) => Awaited<ReturnType<LiveUpstream['close']>>;
}

export function fakeLive(): FakeLive {
  let n = 0;
  const live: FakeLive = {
    created: [],
    closed: [],
    answer: () => Response.json({ session: { id: 'sess_' + ++n }, transport: { sdp: 'v=0\r\nanswer-' + n + '\r\n' } }, { status: 201 }),
    closeOutcome: () => 'closed',
    async create(body) {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      live.created.push(parsed);
      return live.answer(parsed);
    },
    async close(id) {
      live.closed.push(id);
      return live.closeOutcome(id);
    },
  };
  return live;
}

export interface Harness {
  live: FakeLive;
  setNow(t: number): void;
  deps: GatewayDeps;
  core: GatewayLedgerCore;
  logs: LogEntry[];
  sent: { body: Record<string, unknown> }[];
  work: Promise<unknown>[];
  setProvider(p: (body: Record<string, unknown>, signal: AbortSignal) => Promise<Response> | Response): void;
  request(method: string, path: string, opts?: { email?: string | null; body?: unknown; origin?: string | null; consent?: string; headers?: Record<string, string> }): Promise<Response>;
  settle(): Promise<void>;
}

export function harness(env: GatewayEnv = ENV): Harness {
  const config = loadGatewayConfig(env);
  const core = new GatewayLedgerCore(memorySql());
  const logs: LogEntry[] = [];
  const sent: { body: Record<string, unknown> }[] = [];
  const work: Promise<unknown>[] = [];
  let respond: (body: Record<string, unknown>, signal: AbortSignal) => Promise<Response> | Response = () => {
    throw new Error('provider not expected');
  };
  const provider: Provider = async (body, signal) => {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    sent.push({ body: parsed });
    return respond(parsed, signal);
  };
  const live = fakeLive();
  let clock = NOW;
  const deps: GatewayDeps = {
    config,
    ledger: asyncGatewayLedger(core),
    keys: config.access ? new AccessKeys(config.access, teamKeysFetch) : null,
    signer: new ItemSigner(config.signingKey || 'unset-signing-key-for-tests-only'),
    provider,
    live,
    now: () => clock,
    uuid: () => crypto.randomUUID(),
    waitUntil: (p) => work.push(p),
    log: (e) => logs.push(e),
  };
  return {
    live,
    setNow(t) {
      clock = t;
    },
    deps,
    core,
    logs,
    sent,
    work,
    setProvider(p) {
      respond = p;
    },
    async request(method, path, opts = {}) {
      const { handleGateway } = await import('../src/gateway/handler');
      const headers = new Headers(opts.headers);
      const email = opts.email === undefined ? 'tester@example.com' : opts.email;
      if (email) headers.set('Cf-Access-Jwt-Assertion', await accessJwt(email));
      const origin = opts.origin === undefined ? APP : opts.origin;
      if (origin) headers.set('Origin', origin);
      if (opts.consent !== undefined) headers.set('X-StockPilot-Consent', opts.consent);
      const body = opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
      if (body) headers.set('Content-Type', 'application/json');
      return handleGateway(new Request(APP + '/api/ai/' + path, { method, headers, body }), deps);
    },
    async settle() {
      await Promise.all(work);
    },
  };
}

/** Reads the gateway's own stream into [event, data] pairs. */
export async function readEvents(response: Response): Promise<[string, Record<string, unknown>][]> {
  const text = await response.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n');
      const event = lines.find((l) => l.startsWith('event: '))!.slice(7);
      const data = JSON.parse(lines.find((l) => l.startsWith('data: '))!.slice(6)) as Record<string, unknown>;
      return [event, data];
    });
}

export const CONTEXT = { mode: 'reseller', currency: 'USD', salesEnabled: true, today: '2026-12-27', dataset: 'demo' };
export const chatBody = (items: unknown[], over: Record<string, unknown> = {}) => ({ turnId: '5d0c3e7a-8b2f-4c1d-9e6a-1f2b3c4d5e6f', items, context: CONTEXT, ...over });
export const userMessage = (content: string) => ({ type: 'message', role: 'user', content });
