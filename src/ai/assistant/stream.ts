import { parseArguments } from './tools';

// The gateway sends SSE, not the provider's raw stream. Keep opaque reasoning
// in protocol history only. Never render, parse or persist encrypted content.
type Call = { type: 'function_call'; call_id: string; name: string; arguments: string };
export type StateItem = { type: 'server_item'; sig: string; item: { type: string; [field: string]: unknown } };
type Seconds = { used: number; limit: number };
export type Allowance = { day: Budget; month: Budget; voiceSeconds?: { day: Seconds; month: Seconds } };
type Budget = { usedMicros: number; limitMicros: number; resetsAt: string };
export function validAllowance(a: Allowance): boolean {
  return [a?.day, a?.month].every(b => Number.isSafeInteger(b?.usedMicros) && b.usedMicros >= 0 &&
    Number.isSafeInteger(b?.limitMicros) && b.limitMicros >= 0 && typeof b.resetsAt === 'string');
}
const invalid = () => new Error('invalid_stream');

async function* events(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel);
  let buffer = '', bytes = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 1024 * 1024) throw invalid();
      buffer += decoder.decode(chunk.value, { stream: true });
      let boundary;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const lines = buffer.slice(0, boundary.index).split(/\r?\n/);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = lines.filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart());
        if (data.length) yield { event: lines.find(l => l.startsWith('event:'))?.slice(6).trim(), data: JSON.parse(data.join('\n')) };
      }
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

// Only the server can verify signatures. Validate the envelope and inspect
// call metadata, but never project or rewrite provider items for replay.
function stateItem(i: StateItem): StateItem {
  if (i?.type !== 'server_item' || Object.keys(i).length !== 3 || typeof i.sig !== 'string' || !i.sig.trim() ||
      typeof i.item?.type !== 'string' || !i.item.type) throw invalid();
  if (i.item.type === 'function_call' && (typeof i.item.call_id !== 'string' || typeof i.item.name !== 'string' ||
      !i.item.name || typeof i.item.arguments !== 'string')) throw invalid();
  return i;
}

// JSON object member order is immaterial, including inside purchase lines.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) =>
    Object.hasOwn(b, k) && sameValue(v, (b as Record<string, unknown>)[k]));
}

// Like ownerVoice/events, queue calls until completion. Match the state snapshot
// against every event before executing even the first tool in a batch.
export async function readRound(res: Response, signal: AbortSignal, seen: Set<string>, delta: (text: string) => void) {
  if (!res.body || !res.headers.get('content-type')?.startsWith('text/event-stream')) throw invalid();
  const pending: { id: string; name: string; args: unknown }[] = [];
  let reply = '', meta = false, items: StateItem[] | undefined, allowance: Allowance | undefined;
  for await (const { event, data } of events(res.body, signal)) {
    if (event === 'error') throw new Error(data.code);
    if (!meta && event !== 'meta') throw invalid();
    switch (event) {
      case 'meta':
        if (meta || typeof data.requestId !== 'string') throw invalid();
        meta = true;
        break;
      case 'text.delta':
        if (items || typeof data.text !== 'string') throw invalid();
        reply += data.text;
        delta(data.text);
        break;
      case 'tool_call':
        if (items || !data.call_id || typeof data.call_id !== 'string' || seen.has(data.call_id)) throw invalid();
        seen.add(data.call_id);
        pending.push({ id: data.call_id, name: data.name, args: data.arguments });
        break;
      case 'state':
        if (items || !Array.isArray(data.items)) throw invalid();
        items = data.items.map(stateItem);
        break;
      case 'usage':
        if (!items || allowance || !validAllowance(data.allowance)) throw invalid();
        allowance = data.allowance;
        break;
      case 'done': {
        if (data.status === 'incomplete') {
          if (data.reason !== 'max_output_tokens' || items?.length !== 0 || pending.length || !allowance)
            throw new Error('incomplete');
          return { truncated: true, items: [], calls: [], allowance, reply: '' };
        }
        if (!items?.length || !allowance) throw invalid();
        const calls = items.map(i => i.item).filter((i): i is Call => i.type === 'function_call');
        if (calls.length !== pending.length || data.status !== (calls.length ? 'requires_tool_results' : 'completed')) throw invalid();
        for (const [index, call] of calls.entries()) {
          const p = pending[index], args = parseArguments(call.arguments);
          if (p.id !== call.call_id || p.name !== call.name || !sameValue(args, p.args)) throw invalid();
        }
        return { truncated: false, items, calls, allowance, reply };
      }
    }
  }
  throw invalid();
}
