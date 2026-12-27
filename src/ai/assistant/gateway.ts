import { decode, type Purpose } from '../attachments/review';
import type { Limits, Prepared } from '../attachments/media';
import type { CalcContext } from '../../insights/calculations';
import type { DatasetId } from '../../domain/types';
import { BUILD_ID } from '../../lib/buildInfo';
import { salesEnabled } from '../../lib/modes';
import type { Card } from './drafts';
import { ToolSession } from './session';
import { readRound, validAllowance, type Allowance, type StateItem } from './stream';

export const CONSENT_VERSION = '2027-01-v1';
type Item = StateItem | { type: 'message'; role: 'user'; content: string }
  | { type: 'function_call_output'; call_id: string; output: string };
export type History = Item[][];
export type Status = {
  contractVersion: number;
  enabled: boolean;
  reason: string | null;
  features: { chat: boolean; voice?: boolean; attachments?: boolean };
  voiceReason?: string | null;
  realRecords: boolean;
  user: { label: string };
  consent: { required: string; given: string | null };
  allowance: Allowance;
  limits: { maxMessageChars: number; maxItems: number; maxRequestBytes: number; maxToolRounds: number; attachments?: Limits; voice?: { blockSeconds: number; maxCallSeconds: number } };
};
export type Turn = {
  ctx: CalcContext; dataset: DatasetId; status: Status; text: string; cards: Card[]; history: History;
  signal: AbortSignal; delta: (text: string) => void; progress?: (name: string) => void;
};

function check(status: Status) {
  const l = status.limits;
  if (status.contractVersion !== 1 || status.enabled !== true || status.features?.chat !== true ||
      status.consent?.required !== CONSENT_VERSION || typeof status.user?.label !== 'string' ||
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

  private async send(path: 'attachments/extract' | 'status' | 'consent' | 'chat' | 'voice/session' | 'voice/renew' | 'voice/close', method: string, signal: AbortSignal, body?: string) {
    signal.throwIfAborted();
    const res = await this.request('/api/ai/' + path, {
      method, signal, body, keepalive: path === 'voice/close', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-StockPilot-Build': BUILD_ID,
        'X-StockPilot-Consent': path === 'status' ? '' : CONSENT_VERSION },
    });
    if (!res.ok) {
      const error = await res.json().catch(() => null);
      throw new Error(error?.error?.code ?? 'unavailable');
    }
    return res;
  }

  async voice(action: 'session' | 'renew' | 'close', body: object, signal: AbortSignal) {
    const res = await this.send(`voice/${action}`, 'POST', signal, JSON.stringify(body));
    return res.json();
  }

  async extract(input: Prepared, purpose: Purpose, ctx: CalcContext, dataset: DatasetId, status: Status, signal: AbortSignal) {
    check(status);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || dataset !== 'demo' ||
        status.consent.given !== CONSENT_VERSION || !status.features.attachments || !status.limits.attachments)
      throw Error('Only sample documents in the local demo are supported.');
    const requestId = crypto.randomUUID();
    const context = { mode: ctx.settings.mode, currency: ctx.settings.currency, today: ctx.today,
      salesEnabled: salesEnabled(ctx.settings), dataset };
    const body = JSON.stringify({ requestId, purpose, pages: input.pages, context });
    if (body.length > 17000000) throw Error('Document too large. Split it first.');
    let result: unknown;
    try {
      const response = await this.send('attachments/extract', 'POST', signal, body);
      result = await response.json();
    } catch (e) {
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
  async agree(signal: AbortSignal) {
    const res = await this.send('consent', 'POST', signal, JSON.stringify({ version: CONSENT_VERSION }));
    if ((await res.json()).given !== CONSENT_VERSION) throw new Error('consent_required');
  }
  async withdraw(signal: AbortSignal) {
    await this.send('consent', 'DELETE', signal);
  }

  async chat({ ctx, dataset, status, text, cards, history, delta, signal, progress }: Turn) {
    // A server configuration change alone must never unlock real inventory.
    if (dataset === 'real') throw new Error('real_records_not_allowed');
    check(status);
    if (status.consent.given !== CONSENT_VERSION) throw new Error('consent_required');
    const { limits } = status;
    if (!text.trim() || text.length > limits.maxMessageChars) throw new Error('invalid_request');
    const context = { mode: ctx.settings.mode, currency: ctx.settings.currency, salesEnabled: salesEnabled(ctx.settings),
      today: ctx.today, dataset };
    const turnId = crypto.randomUUID();
    const previous = [...history];
    const latest: Item[] = [{ type: 'message', role: 'user', content: text }];
    const seen = new Set(previous.flat().filter(i => i.type === 'function_call_output').map(c => c.call_id));
    const session = new ToolSession(ctx, cards);
    for (let round = 0; ; round++) {
      const body = encode(previous, latest, turnId, context, limits);
      const res = await this.send('chat', 'POST', signal, body);
      const result = await readRound(res, signal, seen, delta);
      signal.throwIfAborted();
      // Retain only previously completed tool rounds. Never replay the cut-off turn.
      if (result.truncated) return {
        reply: 'That list is too long for one reply. Send it in parts of 20 lines.',
        history, cards: session.cards, allowance: { ...status.allowance, ...result.allowance },
      };
      latest.push(...result.items);
      if (!result.calls.length) {
        const { reply } = result;
        if (!reply.trim()) throw new Error('invalid_stream');
        return { reply, history: [...previous, latest], cards: session.cards, allowance: { ...status.allowance, ...result.allowance } };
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
