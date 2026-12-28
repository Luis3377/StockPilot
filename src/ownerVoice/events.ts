// Adapted from the completed-response loop in the owner trial at cca26b3.
import type { ToolSession } from '../ai/assistant/session';

type Call = { type: string; call_id: string; name: string; arguments: string };
type Event = { delegation_id?: string; event?: { type: string; response?: { id?: string }; item?: Call } };

/**
 * Lookup rounds in a call (one round = the tool calls of one delegated response, then one
 * response.create). The call is charged $0.06 a minute, of which voice is $0.05: the rest covers
 * the delegated gpt-6-luna rounds, at most about $0.0015 each. So the budget grows with the call's
 * length instead of stopping at a fixed 12, which a normal 5-minute conversation could reach:
 * 6 to start, then 1 more every 20 seconds (21 in 5 minutes, at most 3 a minute after the start).
 * Past the budget the lookup is refused and the call goes on; the third refusal ends it.
 * 4 rounds in a row without a spoken answer still end it, as before (a loop).
 */
export const ROUNDS = { start: 6, everySeconds: 20, inARow: 4, refusals: 3 } as const;
export const roundsAllowed = (seconds: number) => ROUNDS.start + Math.floor(Math.max(0, seconds) / ROUNDS.everySeconds);
const REFUSED = { ok: false, error: 'not_allowed',
  message: 'Too many lookups in a short time. Say so in one short sentence and ask them to try again in a few seconds, or to type it in the chat.' };

// Live forwards completed function items separately from the response snapshot.
// Ignore partial, duplicate and cancelled work, then continue once per batch.
export function toolEvents(tools: Pick<ToolSession, 'run'> & Partial<Pick<ToolSession, 'endTurn'>>, send: (command: object) => void,
  changed: () => void, stop: (message: string) => void, now: () => number = Date.now) {
  const started = now();
  let consecutive = 0;
  let total = 0;
  let refusals = 0;
  let stopped = false;
  const seen = new Set<string>();
  const pending = new Map<string, { id: string; calls: Call[] }>();
  const end = () => {
    stopped = true;
    pending.clear();
    stop('Tool limit reached. Call ended. Review any unsaved draft.');
  };
  return ({ delegation_id: delegation, event }: Event) => {
    if (stopped || !delegation || !event) return;
    const id = event.response?.id;
    if (event.type === 'response.created' && id) {
      pending.set(delegation, { id, calls: [] });
      return;
    }
    const batch = pending.get(delegation);
    if (!batch) return;
    if (event.type === 'response.output_item.done') {
      const item = event.item;
      if (item?.type !== 'function_call' || !item.call_id || seen.has(item.call_id) ||
          typeof item.name !== 'string' || typeof item.arguments !== 'string') return;
      seen.add(item.call_id);
      batch.calls.push(item);
      return;
    }
    if (id !== batch.id || !['response.completed', 'response.failed', 'response.incomplete', 'response.cancelled'].includes(event.type)) return;
    pending.delete(delegation);
    if (event.type !== 'response.completed') return;
    if (!batch.calls.length) {
      // An answer without lookups: the question is done, and "the second one" now means the latest list.
      consecutive = 0;
      tools.endTurn?.();
      return;
    }
    // Count each batch that would send response.create. Stop BEFORE executing
    // any over-limit tool, even if the next call has a fresh delegation ID.
    if (++consecutive > ROUNDS.inARow) return end();
    const over = total >= roundsAllowed((now() - started) / 1000);
    if (over && ++refusals >= ROUNDS.refusals) return end();
    if (!over) total++;
    for (const call of batch.calls) {
      const result = over ? REFUSED : tools.run(call.name, call.arguments);
      send({ type: 'response.item.create', item: { type: 'function_call_output',
        call_id: call.call_id, output: JSON.stringify(result) } });
    }
    if (!over) changed();
    send({ type: 'response.create' });
  };
}
