import { checkQuote, quoteBytes, type Quote } from './quote';
import { decode, type Purpose } from '../attachments/review';
import { ATTACHMENT_CONSENT } from './consent';
import { bounds, type Limits, type Prepared } from '../attachments/media';
import type { CalcContext } from '../../insights/calculations';
import type { DatasetId } from '../../domain/types';
import { BUILD_ID } from '../../lib/buildInfo';
import { salesEnabled } from '../../lib/modes';
import type { Card } from './drafts';
import { ToolSession } from './session';
import type { ShownList } from './results';
import { readRound, validAllowance, type Allowance, type StateItem } from './stream';

export const CONSENT_VERSION = '2027-01-v1';
export const CONTINUITY_CONSENT = '2027-01-v2';
type Item = Quote | StateItem | { type: 'message'; role: 'user'; content: string }
  | { type: 'function_call_output'; call_id: string; output: string };
export type History = Item[][];
export type Status = {
  contractVersion: number;
  enabled: boolean;
  reason: string | null;
  userScope?: string;
  features: { continuity?: boolean; chat: boolean; voice?: boolean; attachments?: boolean };
  voiceReason?: string | null;
  realRecords: boolean;
  user: { label: string };
  consent: { required: string; given: string | null };
  allowance: Allowance;
  limits: { maxMessageChars: number; maxItems: number; maxRequestBytes: number; maxToolRounds: number; attachments?: Limits; voice?: { blockSeconds: number; maxCallSeconds: number } };
};
export type Turn = {
  ctx: CalcContext; dataset: DatasetId; status: Status; text: string; cards: Card[]; history: History; quote?: Quote;
  signal: AbortSignal; delta: (text: string) => void; progress?: (name: string) => void;
  /** Lists on screen so far in this conversation (results.ts), returned updated as `shown`. */
  shown?: ShownList[];
  /** True once the page draws `results`: tool outputs then say on_screen. */
  screen?: boolean;
};

const validScope = (s: Status) => typeof s.userScope === 'string' && /^[A-Za-z0-9_-]{22}$/.test(s.userScope);

export function hasContinuity(s?: Status): boolean {
  return !!s?.enabled && s.features.continuity === true && validScope(s) &&
    [CONTINUITY_CONSENT, ATTACHMENT_CONSENT].includes(s.consent.required) && s.consent.given === s.consent.required;
}

export class AttachmentsUnavailable extends Error {}

export function canAttach(s: Status, dataset: DatasetId): boolean {
  if (dataset !== 'demo' || s.features?.attachments !== true || s.consent?.required !== ATTACHMENT_CONSENT ||
      s.consent.given !== ATTACHMENT_CONSENT || !validScope(s) || !s.limits?.attachments) return false;
  try {
    check(s);
    bounds(s.limits.attachments);
    return true;
  } catch { return false; }
}

// Leave signed items untouched. Only the latest quote can name outstanding
// cards. Remove oldest quoted pairs first, across the whole request.
function fitQuotes(history: History, next: Quote, cards: Card[]): History {
  if (!checkQuote(next) || next.source === 'text' || next.drafts.some(d => !cards.some(c => c.id === d.id)))
    throw Error('invalid quote');
  let bytes = 4096 - quoteBytes(next), pairs = 6 - next.pairs.length;
  const result = history.slice();
  for (let i = result.length-1; i >= 0; --i) {
    const [first, ...rest] = result[i];
    if (first?.type !== 'quote') continue;
    const older = { ...first, drafts: [], pairs: pairs ? first.pairs.slice(-pairs) : [] };
    while (older.pairs.length && quoteBytes(older) > bytes) older.pairs.shift();
    result[i] = rest;
    if (older.pairs.length) {
      result[i].unshift(older);
      bytes -= quoteBytes(older);
      pairs -= older.pairs.length;
    }
  }
  return result;
}

function check(status: Status) {
  const l = status.limits;
  if (status.contractVersion !== 1 || status.enabled !== true || status.features?.chat !== true ||
      (status.consent?.required !== ATTACHMENT_CONSENT &&
        status.consent?.required !== (status.features.continuity === true ? CONTINUITY_CONSENT : CONSENT_VERSION)) ||
      (status.features.continuity === true && !validScope(status)) || typeof status.user?.label !== 'string' ||
      !validAllowance(status.allowance) || !l ||
      ![l.maxMessageChars, l.maxItems, l.maxRequestBytes, l.maxToolRounds].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('unavailable');
  }
}

function encode(history: History, latest: Item[], turnId: string, context: object, limits: Status['limits']) {
  // Drop whole user exchanges only. A tool result must stay with its call and opaque reasoning.
  for (;;) {
    const items = [...history.flat(), ...latest];
    const body = JSON.stringify({ items, turnId, context });
    if (items.length <= limits.maxItems && new TextEncoder().encode(body).length <= limits.maxRequestBytes) return body;
    if (!history.length) throw new Error('request_too_large');
    history.shift();
  }
}

export class Gateway {
  constructor(private request: typeof fetch) {}

  private async send(path: 'attachments/extract' | 'status' | 'consent' | 'chat' | 'voice/session' | 'voice/renew' | 'voice/close', method: string, signal: AbortSignal, body?: string, version = CONSENT_VERSION) {
    signal.throwIfAborted();
    const res = await this.request('/api/ai/' + path, {
      method, signal, body, keepalive: path === 'voice/close', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-StockPilot-Build': BUILD_ID,
        'X-StockPilot-Consent': path === 'status' ? '' : version },
    });
    if (!res.ok) {
      const error = await res.json().catch(() => null);
      throw new Error(error?.error?.code ?? 'unavailable');
    }
    return res;
  }

  async voice(action: 'session' | 'renew' | 'close', body: object, signal: AbortSignal, version = CONSENT_VERSION) {
    const res = await this.send(`voice/${action}`, 'POST', signal, JSON.stringify(body), version);
    return res.json();
  }

  // No file bytes in this check. A picker or queued preview can outlive a change
  // of user, withdrawal, pause, or a change to the limits used to prepare it.
  async confirmAttachments(previous: Status, dataset: DatasetId, signal: AbortSignal) {
    if (!canAttach(previous, dataset)) throw new AttachmentsUnavailable();
    try {
      const now = await this.status(AbortSignal.any([signal, AbortSignal.timeout(8000)]));
      signal.throwIfAborted();
      if (!canAttach(now, dataset) || now.userScope !== previous.userScope ||
          JSON.stringify(bounds(now.limits.attachments!)) !== JSON.stringify(bounds(previous.limits.attachments!)))
        throw new AttachmentsUnavailable();
    } catch {
      signal.throwIfAborted();
      throw new AttachmentsUnavailable();
    }
  }

  async extract(input: Prepared, purpose: Purpose, ctx: CalcContext, dataset: DatasetId, status: Status, signal: AbortSignal) {
    await this.confirmAttachments(status, dataset, signal);
    const requestId = crypto.randomUUID();
    const context = { mode: ctx.settings.mode, currency: ctx.settings.currency, today: ctx.today,
      salesEnabled: salesEnabled(ctx.settings), dataset };
    const body = JSON.stringify({ requestId, purpose, pages: input.pages, context });
    if (body.length > 17000000) throw Error('Document too large. Split it first.');
    let result: unknown;
    try {
      const response = await this.send('attachments/extract', 'POST', signal, body, status.consent.required);
      result = await response.json();
    } catch (e) {
      if (e instanceof Error && ['not_configured','consent_required','paused','real_records_not_allowed'].includes(e.message))
        throw new AttachmentsUnavailable();
      if (e instanceof Error && ['document_allowance_used','daily_allowance_used','monthly_allowance_used'].includes(e.message))
        throw Error('Allowance used. Try again after the reset.');
      signal.throwIfAborted();
      throw Error('Could not read the sample. No retry was made.');
    }
    return decode(result, requestId, purpose, input.pages.length);
  }

  async status(signal: AbortSignal): Promise<Status> {
    const result = await (await this.send('status', 'GET', signal)).json();
    check(result);
    return result;
  }
  async confirmContinuity(previous: Status, signal: AbortSignal) {
    if (!hasContinuity(previous)) throw Error('continuity_off');
    const now = await this.status(signal);
    if (!hasContinuity(now) || now.userScope !== previous.userScope) throw Error('consent_required');
  }
  async agree(signal: AbortSignal, version = CONSENT_VERSION) {
    const res = await this.send('consent', 'POST', signal, JSON.stringify({ version }), version);
    if ((await res.json()).given !== version) throw new Error('consent_required');
  }
  async withdraw(signal: AbortSignal, version = CONSENT_VERSION) {
    await this.send('consent', 'DELETE', signal, undefined, version);
  }

  async chat({ ctx, dataset, status, text, cards, history, quote, delta, signal, progress, shown, screen }: Turn) {
    // A server configuration change alone must never unlock real inventory.
    if (dataset !== 'demo') throw new Error('real_records_not_allowed');
    check(status);
    if (status.consent.given !== status.consent.required) throw new Error('consent_required');
    const { limits } = status;
    if (!text.trim() || text.length > limits.maxMessageChars) throw new Error('invalid_request');
    const context = { mode: ctx.settings.mode, currency: ctx.settings.currency, salesEnabled: salesEnabled(ctx.settings),
      today: ctx.today, dataset };
    const turnId = crypto.randomUUID();
    if (quote || history.some(group => group.some(i => i.type === 'quote')))
      await this.confirmContinuity(status, signal);
    const previous = quote ? fitQuotes(history, quote, cards) : [...history];
    const latest: Item[] = [{ type: 'message', role: 'user', content: text }];
    if (quote) latest.unshift(quote);
    const seen = new Set(previous.flat().filter(i => i.type === 'function_call_output').map(c => c.call_id));
    const session = new ToolSession(ctx, cards, { shown, screen });
    for (let round = 0; ; round++) {
      const body = encode(previous, latest, turnId, context, limits);
      const res = await this.send('chat', 'POST', signal, body, status.consent.required);
      const result = await readRound(res, signal, seen, delta);
      signal.throwIfAborted();
      // Retain only previously completed tool rounds. Never replay the cut-off turn.
      if (result.truncated) return {
        reply: 'That list is too long for one reply. Send it in parts of 20 lines.',
        history, cards: session.cards, results: session.results, shown: session.shown, allowance: { ...status.allowance, ...result.allowance },
      };
      latest.push(...result.items);
      if (!result.calls.length) {
        const { reply } = result;
        if (!reply.trim()) throw new Error('invalid_stream');
        return { reply, history: [...previous, latest], cards: session.cards, results: session.results, shown: session.shown,
          allowance: { ...status.allowance, ...result.allowance } };
      }
      if (round >= limits.maxToolRounds) throw new Error('tool_rounds_exceeded');
      progress?.(result.calls[0].name);
      for (const call of result.calls) {
        const output = JSON.stringify(session.run(call.name, call.arguments));
        latest.push({ type: 'function_call_output', call_id: call.call_id, output });
      }
    }
  }
}
