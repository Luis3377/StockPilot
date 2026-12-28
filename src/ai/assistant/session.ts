import { newId } from '../../domain/ids';
import type { CalcContext } from '../../insights/calculations';
import { checkedCall, parseArguments, type Args } from './tools';
import { propose, stockWarnings, type Card } from './drafts';
import { brief, failure, lookup } from './read';
import { isList, pickFrom, remember, type Result, type ShownList } from './results';

function bounded(result: object) {
  if (new TextEncoder().encode(JSON.stringify(result)).length > 16_000) {
    return failure('invalid', 'Too many results. Narrow the search or request fewer rows.');
  }
  return result;
}

export type SessionOptions = {
  /** Lists already on screen in this conversation, from the previous turn or call, so "the second one" carries over. */
  shown?: ShownList[];
  /**
   * The page draws every result in `results`. Only then do tool outputs say `on_screen`, which the
   * instructions require before the assistant mentions the screen. Off until the page draws them.
   */
  screen?: boolean;
};

// Same run(name, raw) interface as ownerVoice/demo. A turn works on its own copy.
// Only the caller can publish its cards and results, after a complete, uncancelled response.
export class ToolSession {
  /** Results for the screen, in the order the lookups ran. Built from local calculations only. */
  results: Result[] = [];
  /** The lists on screen, most recent last: pass it to the next turn's or call's session. */
  shown: ShownList[];
  private screen: boolean;
  private turn = newId();
  constructor(private ctx: CalcContext, public cards: Card[] = [], options: SessionOptions = {}) {
    this.shown = [...(options.shown ?? [])];
    this.screen = options.screen ?? false;
  }
  /** In a call, one session spans many questions: call this once the assistant has answered one. */
  endTurn() {
    this.turn = newId();
  }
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
      if (call.name === 'pick_from_list') return this.pick(call.args);
      const { output, result } = lookup(this.ctx, call);
      if (!result) return output;
      const rows = isList(result) ? { rows: result.rows.length, total: result.total } : {};
      const sent = bounded({ ok: true, ...output, ...(this.screen ? { on_screen: { kind: result.kind, ...rows } } : {}) });
      if (!('error' in sent)) {
        this.results.push(result);
        if (isList(result)) this.shown = remember(this.shown, result, this.turn);
      }
      return sent;
    } catch {
      return failure('invalid', 'Unable to verify those details. Check the record and try again.');
    }
  }
  private pick({ position, list }: Args<'pick_from_list'>) {
    const picked = pickFrom(this.shown, position, list);
    if (!picked.ok) return { ...failure(picked.reason === 'no_list' ? 'not_found' : 'invalid', picked.message), ...(picked.lists ? { lists: picked.lists } : {}) };
    const item = this.ctx.data.items.find(i => i.id === picked.itemId);
    if (!item) return failure('not_found', `Position ${picked.position} in "${picked.list.title}" has since been deleted. Ask which item they mean.`);
    // The row the person saw, by its ID when the list was drawn; the item's details as they are now.
    return { ok: true, list: { kind: picked.list.kind, title: picked.list.title, position: picked.position, of: picked.list.total },
      item: { ...brief(item), category: item.category } };
  }
}
