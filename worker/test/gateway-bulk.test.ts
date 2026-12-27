// Bulk purchases typed or pasted into Ask: a long list is drafted in rounds of
// PURCHASE_LINES_PER_CALL lines, so no single reply outgrows the output cap and is cut off.

import { describe, expect, it } from 'vitest';
import { loadGatewayConfig, REQUEST_LIMITS } from '../src/gateway/config';
import { INSTRUCTIONS, PURCHASE_LINES_PER_CALL } from '../src/gateway/openai';
import { ENV, chatBody, completed, functionCall, harness, message, providerStream, readEvents, reasoning, usage, userMessage, type Harness } from './gatewayHelpers';

const CONSENT = '2027-01-v1';
const chat = (h: Harness, items: unknown[]) => h.request('POST', 'chat', { consent: CONSENT, body: chatBody(items) });
const line = (i: number) => ({ name: 'Box ' + i, quantity: 1, total_cost: i, unit_cost: null, condition: null, category: null, purchase_date: null, source: null });

describe('a long purchase list', () => {
  it('the instructions say how many lines go in one call, and that many fit the output cap with room to reason', () => {
    expect(INSTRUCTIONS).toContain(`put at most ${PURCHASE_LINES_PER_CALL} lines in one propose_purchase call`);
    // About 60 tokens for a filled-in line, plus up to 300 for reasoning and the call itself.
    expect(PURCHASE_LINES_PER_CALL * 60 + 300).toBeLessThanOrEqual(loadGatewayConfig(ENV).maxOutputTokens);
    expect(Math.ceil(100 / PURCHASE_LINES_PER_CALL)).toBeLessThanOrEqual(REQUEST_LIMITS.maxToolRounds);
  });

  it('100 lines are drafted in 5 signed rounds of 20, each at the full output cap, within one question', async () => {
    const h = harness();
    expect((await h.request('POST', 'consent', { body: { version: CONSENT } })).status).toBe(200);
    const pasted = Array.from({ length: 100 }, (_, i) => `Box ${i + 1} x1 $${i + 1}`).join('\n');
    const items: unknown[] = [userMessage('Draft each purchase separately.\n' + pasted)];
    const drafted: string[] = [];
    for (let round = 0; round < 5; round++) {
      const batch = Array.from({ length: PURCHASE_LINES_PER_CALL }, (_, i) => line(round * PURCHASE_LINES_PER_CALL + i + 1));
      h.setProvider(() => providerStream(completed([reasoning('rs_' + round), functionCall('propose_purchase', { items: batch }, 'p' + round)], usage(12_000, 1500))));
      const r = await chat(h, items);
      expect(r.status).toBe(200);
      const events = await readEvents(r);
      await h.settle();
      expect(events.at(-1)).toEqual(['done', { status: 'requires_tool_results' }]);
      const calls = events.filter(([e]) => e === 'tool_call').map(([, d]) => d as { name: string; arguments: { items: { name: string }[] } });
      expect(calls).toHaveLength(1);
      drafted.push(...calls[0].arguments.items.map((l) => l.name));
      items.push(...(events.find(([e]) => e === 'state')![1].items as unknown[]), { type: 'function_call_output', call_id: 'p' + round, output: JSON.stringify({ ok: true, drafts: PURCHASE_LINES_PER_CALL }) });
    }
    h.setProvider(() => providerStream(completed([message('All 100 drafts are ready to review.', 'msg_end')])));
    const last = await chat(h, items);
    expect((await readEvents(last)).at(-1)).toEqual(['done', { status: 'completed' }]);
    await h.settle();
    expect(drafted).toEqual(Array.from({ length: 100 }, (_, i) => 'Box ' + (i + 1)));
    expect(h.sent).toHaveLength(6);
    for (const req of h.sent) expect(req.body).toMatchObject({ max_output_tokens: 1500, store: false });
    expect(String((h.sent[0].body as { instructions: string }).instructions)).toContain('Long lists: put at most 20 lines');
    expect(h.logs.filter((l) => l.route === 'POST /chat').every((l) => !l.invalidToolCalls)).toBe(true);
  });
});
