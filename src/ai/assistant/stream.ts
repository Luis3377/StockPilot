// The gateway sends SSE, not the provider's raw stream. Keep opaque reasoning
// in protocol history only. Never render, parse or persist encrypted content.
import { parseArguments } from './tools';

export type Call = { type: 'function_call'; call_id: string; name: string; arguments: string };
export type StateItem = Call | { type: 'message'; role: 'assistant'; content: string }
  | { type: 'reasoning'; id: string; encrypted_content: string };
export type Allowance = { day: Budget; month: Budget };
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

function stateItem(i: StateItem): StateItem {
  if (i.type === 'message' && i.role === 'assistant' && typeof i.content === 'string')
    return { type: i.type, role: i.role, content: i.content };
  if (i.type === 'reasoning' && typeof i.id === 'string' && typeof i.encrypted_content === 'string')
    return { type: i.type, id: i.id, encrypted_content: i.encrypted_content };
  if (i.type === 'function_call' && typeof i.call_id === 'string' && typeof i.name === 'string' && typeof i.arguments === 'string')
    return { type: i.type, call_id: i.call_id, name: i.name, arguments: i.arguments };
  throw invalid();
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
  let meta = false, items: StateItem[] | undefined, allowance: Allowance | undefined;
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
        if (data.status === 'incomplete') throw new Error('incomplete');
        if (!items || !allowance) throw invalid();
        const calls = items.filter(i => i.type === 'function_call');
        if (calls.length !== pending.length || data.status !== (calls.length ? 'requires_tool_results' : 'completed')) throw invalid();
        for (const [index, call] of calls.entries()) {
          const p = pending[index], args = parseArguments(call.arguments);
          if (p.id !== call.call_id || p.name !== call.name || !args || !sameValue(args, p.args)) throw invalid();
        }
        return { items, calls, allowance };
      }
    }
  }
  throw invalid();
}
