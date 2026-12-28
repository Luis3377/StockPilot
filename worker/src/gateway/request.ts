// Checks a chat request (contract §5.1) before anything is reserved or sent to the provider.
// Only three kinds of entry are accepted, each with exactly its own keys; items the server made
// must carry a valid signature for this person; tool results must answer the server's calls.

import { MAX_TOOL_OUTPUT_CHARS, type RequestLimits } from './config';
import { QUOTE_LIMITS, quoteBytes, quoteProblem, type Quote } from './continuity';
import type { ItemSigner } from './sign';

export type Entry =
  | { type: 'message'; role: 'user'; content: string }
  | { type: 'server_item'; sig: string; item: Record<string, unknown> }
  | { type: 'function_call_output'; call_id: string; output: string }
  | Quote;

export interface ChatContext {
  mode: 'reseller' | 'collector' | 'business';
  currency: string;
  salesEnabled: boolean;
  today: string;
  dataset: 'real' | 'demo' | 'practice';
}

export interface ChatRequest {
  turnId: string;
  entries: Entry[];
  context: ChatContext;
  /** Tool rounds already answered since the latest user message. */
  rounds: number;
  /** Quote entries (contract §12) and their bytes, for the logs. */
  quotes: number;
  quoteBytes: number;
}

export interface ParseOptions {
  /** AI_CONTINUITY_ENABLED: quote entries are accepted (contract §12). */
  continuity?: boolean;
}

export type Refusal = { ok: false; status: 400 | 413 | 422; code: 'invalid_request' | 'request_too_large' | 'tool_rounds_exceeded'; detail: string };
export type Parsed = { ok: true; request: ChatRequest } | Refusal;

/** Currencies the app offers (src/lib/modes.ts CURRENCIES). */
export const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'MXN', 'JPY'] as const;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CALL_ID = /^[A-Za-z0-9_-]{1,128}$/;
// People type newlines and tabs; no other control characters.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const refuse = (detail: string, status: Refusal['status'] = 400, code: Refusal['code'] = 'invalid_request'): Refusal => ({ ok: false, status, code, detail });
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));

export function realDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function entry(v: unknown, limits: RequestLimits, options: ParseOptions): Entry | string {
  if (!isObject(v)) return 'an entry is not an object';
  switch (v.type) {
    case 'quote':
      if (!options.continuity) return 'continuity_off';
      return quoteProblem(v) === null ? (v as unknown as Quote) : 'quote';
    case 'message':
      if (!exactKeys(v, ['type', 'role', 'content']) || v.role !== 'user') return 'only user messages may be sent';
      if (typeof v.content !== 'string' || !v.content.trim()) return 'a message is empty';
      if (v.content.length > limits.maxMessageChars) return 'a message is too long';
      if (CONTROL.test(v.content)) return 'a message has control characters';
      return v as Entry;
    case 'server_item':
      if (!exactKeys(v, ['type', 'sig', 'item']) || typeof v.sig !== 'string' || !isObject(v.item)) return 'a server item is malformed';
      return v as Entry;
    case 'function_call_output':
      if (!exactKeys(v, ['type', 'call_id', 'output'])) return 'a tool result is malformed';
      if (typeof v.call_id !== 'string' || !CALL_ID.test(v.call_id)) return 'a tool result has a bad call_id';
      if (typeof v.output !== 'string' || v.output.length > MAX_TOOL_OUTPUT_CHARS) return 'a tool result is too long';
      return v as Entry;
    default:
      return 'unknown entry type';
  }
}

export function parseContext(v: unknown): ChatContext | null {
  if (!isObject(v) || !exactKeys(v, ['mode', 'currency', 'salesEnabled', 'today', 'dataset'])) return null;
  if (!['reseller', 'collector', 'business'].includes(v.mode as string)) return null;
  if (!(CURRENCIES as readonly string[]).includes(v.currency as string)) return null;
  if (typeof v.salesEnabled !== 'boolean' || !realDate(v.today)) return null;
  if (!['real', 'demo', 'practice'].includes(v.dataset as string)) return null;
  return v as unknown as ChatContext;
}

/**
 * Contract §12.2: each quote is followed, after any further quotes, by a user message (so never last
 * and never inside a tool round), none quotes typed turns, and together they hold at most 4,096
 * bytes, 6 pairs and 20 drafts, with drafts only on the last quote.
 */
function quotesProblem(entries: Entry[]): string | null {
  const quotes = entries.flatMap((e, i) => (e.type === 'quote' ? [{ q: e, i }] : []));
  for (const { q, i } of quotes) {
    const next = entries.slice(i + 1).find((e) => e.type !== 'quote');
    if (next?.type !== 'message') return 'a quote must come immediately before a user message';
    if (q.source === 'text') return 'typed turns are already in the conversation';
  }
  if (quotes.reduce((n, { q }) => n + quoteBytes(q), 0) > QUOTE_LIMITS.maxBytes) return 'quotes over 4,096 bytes';
  if (quotes.reduce((n, { q }) => n + q.pairs.length, 0) > QUOTE_LIMITS.maxPairs) return 'more than 6 quoted pairs';
  if (quotes.reduce((n, { q }) => n + q.drafts.length, 0) > QUOTE_LIMITS.maxDrafts) return 'more than 20 quoted drafts';
  if (quotes.slice(0, -1).some(({ q }) => q.drafts.length > 0)) return 'only the last quote may carry drafts';
  return null;
}

/** Shape and size checks; no signatures yet (see verifyConversation). */
export function parseChatRequest(body: string, limits: RequestLimits, options: ParseOptions = {}): Parsed {
  if (new TextEncoder().encode(body).length > limits.maxRequestBytes) return refuse('request is too large', 413, 'request_too_large');
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return refuse('body is not JSON');
  }
  if (!isObject(raw) || !exactKeys(raw, ['turnId', 'items', 'context'])) return refuse('body must have turnId, items and context only');
  if (typeof raw.turnId !== 'string' || !UUID.test(raw.turnId)) return refuse('turnId must be a UUID');
  if (!Array.isArray(raw.items) || raw.items.length === 0) return refuse('items must be a non-empty list');
  if (raw.items.length > limits.maxItems) return refuse('too many items', 413, 'request_too_large');
  const entries: Entry[] = [];
  for (const item of raw.items) {
    const parsed = entry(item, limits, options);
    if (typeof parsed === 'string') return refuse(parsed);
    entries.push(parsed);
  }
  if (quotesProblem(entries)) return refuse('quote');
  const ctx = parseContext(raw.context);
  if (!ctx) return refuse('context is malformed');
  const quotes = entries.filter((e): e is Quote => e.type === 'quote');
  return {
    ok: true,
    request: { turnId: raw.turnId, entries, context: ctx, rounds: 0, quotes: quotes.length, quoteBytes: quotes.reduce((n, q) => n + quoteBytes(q), 0) },
  };
}

/**
 * Checks the conversation's structure and every signature: each server item is this person's,
 * each tool result answers exactly one earlier call, the request ends with a user message or with
 * the results of every call made since it, and no more than maxToolRounds rounds have run.
 */
export async function verifyConversation(request: ChatRequest, userKey: string, signer: ItemSigner, limits: RequestLimits): Promise<{ ok: true; rounds: number } | Refusal> {
  const calls = new Set<string>();
  const answered = new Set<string>();
  let lastUser = -1;
  for (const [i, e] of request.entries.entries()) {
    if (e.type === 'server_item') {
      if (!(await signer.verify(userKey, e.item, e.sig))) return refuse('bad_signature');
      if (e.item.type === 'function_call') {
        const id = e.item.call_id;
        if (typeof id !== 'string' || calls.has(id)) return refuse('duplicate tool call');
        calls.add(id);
      }
    } else if (e.type === 'function_call_output') {
      if (!calls.has(e.call_id) || answered.has(e.call_id)) return refuse('a tool result answers no open call');
      answered.add(e.call_id);
    } else if (e.type === 'message') {
      lastUser = i;
    }
  }
  if (lastUser === -1) return refuse('no user message');
  // OpenAI refuses a conversation with an unanswered call anywhere in it.
  if (answered.size !== calls.size) return refuse('a tool call has no result');
  const tail = request.entries.slice(lastUser + 1);
  if (tail.length > 0) {
    const last = tail[tail.length - 1];
    if (last.type !== 'function_call_output') return refuse('the request must end with a user message or tool results');
  }
  // Every call since the latest user message must be answered before the model is asked again.
  let rounds = 0;
  let inCalls = false;
  for (const e of tail) {
    if (e.type === 'server_item' && e.item.type === 'function_call') {
      if (!inCalls) rounds++;
      inCalls = true;
    } else if (e.type === 'function_call_output') {
      inCalls = false;
    }
  }
  if (rounds > limits.maxToolRounds) return refuse('too many tool rounds in one turn', 422, 'tool_rounds_exceeded');
  return { ok: true, rounds };
}
