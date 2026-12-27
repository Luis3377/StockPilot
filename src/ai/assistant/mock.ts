// Fixtures shared only by the offline unit and browser tests.
const budget = { usedMicros: 1234, limitMicros: 500000, resetsAt: '2026-12-28T00:00:00Z' };
const seconds = { used: 0, limit: 600 };
export const mockStatus = {
  contractVersion: 1, enabled: true, reason: null, features: { chat: true, voice: false, attachments: false },
  realRecords: false, consent: { required: '2027-01-v1', given: '2027-01-v1' }, user: { label: 't…r@e…' },
  allowance: { day: budget, month: budget, voiceSeconds: { day: seconds, month: seconds } },
  limits: { maxMessageChars: 4000, maxItems: 80, maxRequestBytes: 262144, maxToolRounds: 6 },
};
export const event = (name: string, data: object) => 'event: ' + name + '\r\ndata: ' + JSON.stringify(data) + '\r\n\r\n';
export const meta = event('meta', { requestId: 'req', reservedMicros: 2000, model: 'mock' });
export const usage = event('usage', { inputTokens: 10, outputTokens: 10, costMicros: 1234, allowance: mockStatus.allowance });
export function signed(item: { type: string; [key: string]: unknown }, sig = 'fixture-signature') {
  return { type: 'server_item' as const, sig, item };
}
export function answer(text: string) {
  return meta + event('text.delta', { text }) + event('state', { items: [signed({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })] }) +
    usage + event('done', { status: 'completed' });
}
export function requestTools(...calls: { call_id: string; name: string; arguments: object }[]) {
  const items = calls.map(c => signed({ ...c, type: 'function_call', arguments: JSON.stringify(c.arguments) }, 'fixture-' + c.call_id));
  return meta + calls.map(c => event('tool_call', c)).join('') +
    event('state', { items: [signed({ type: 'reasoning', id: 'rs', encrypted_content: 'opaque' }), ...items] }) +
    usage + event('done', { status: 'requires_tool_results' });
}
