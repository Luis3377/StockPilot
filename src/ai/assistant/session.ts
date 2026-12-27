import type { CalcContext } from '../../insights/calculations';
import { checkedCall, parseArguments } from './tools';
import { propose, stockWarnings, type Card } from './drafts';
import { failure, read } from './read';

function bounded(result: object) {
  if (new TextEncoder().encode(JSON.stringify(result)).length > 16_000) {
    return failure('invalid', 'Too many results. Narrow the search or request fewer rows.');
  }
  return result;
}

// Same run(name, raw) interface as ownerVoice/demo. A turn works on its own copy.
// Only the caller can publish its cards, after a complete, uncancelled response.
export class ToolSession {
  constructor(private ctx: CalcContext, public cards: Card[] = []) {}
  run(name: string, raw: string) {
    const call = checkedCall(name, parseArguments(raw));
    if (!call) return failure('invalid', 'Unsupported tool or invalid arguments. Ask for clarification.');
    try {
      if (call.name === 'propose_purchase' || call.name === 'propose_sale' || call.name === 'propose_change') {
        const result = propose(this.ctx, this.cards, call);
        if ('error' in result) return result;
        const warnings = stockWarnings(this.ctx, result.cards);
        const output = bounded({ ok: true, drafts: result.drafts, ...(warnings.length ? { stock_warnings: warnings } : {}) });
        if (!('error' in output)) this.cards = result.cards;
        return output;
      }
      const result = read(this.ctx, call);
      return 'error' in result ? result : bounded({ ok: true, ...result });
    } catch {
      return failure('invalid', 'Unable to verify those details. Check the record and try again.');
    }
  }
}
