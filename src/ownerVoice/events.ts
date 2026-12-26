import type { Demo } from './demo';

type Call = { type: string; call_id: string; name: string; arguments: string };
type Event = { delegation_id?: string; event?: { type: string; response?: { id?: string }; item?: Call } };

// Live forwards completed function items separately from the response snapshot.
// Ignore partial, duplicate and cancelled work, then continue once per batch.
export function toolEvents(demo: Demo, send: (command: object) => void, changed: (error?: string) => void) {
  const seen = new Set<string>();
  const pending = new Map<string, { id: string; calls: Call[] }>();
  return ({ delegation_id: delegation, event }: Event) => {
    if (!delegation || !event) return;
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
    if (event.type !== 'response.completed' || !batch.calls.length) return;
    for (const call of batch.calls) {
      const result = demo.run(call.name, call.arguments);
      changed(result.error);
      send({ type: 'response.item.create', item: { type: 'function_call_output',
        call_id: call.call_id, output: JSON.stringify(result) } });
    }
    send({ type: 'response.create' });
  };
}
