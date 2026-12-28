import { newId } from '../../domain/ids';

// This is a local reading copy. Neither the signed API history nor tool
// arguments, draft objects, voice captions or consent live in this store.
export const HISTORY_KEY = 'stockpilot.ask.demo.text.v1';
export const GENERATION_KEY = 'stockpilot.ask.demo.generation';
export type ChatScope = { userScope: string; generation: string; mode: string; currency: string };
let failed = false;

// Separate from inventory and backups. A reset or a restore must invalidate
// old conversations even after reloading or restoring identical demo records.
export function changeGeneration() {
  try { localStorage.removeItem(GENERATION_KEY); failed = false; }
  catch { failed = true; }
}
export function chatScope(userScope: string, mode: string, currency: string): ChatScope | undefined {
  try {
    if (!failed && !localStorage.getItem(GENERATION_KEY)) localStorage.setItem(GENERATION_KEY, newId());
    const generation = localStorage.getItem(GENERATION_KEY);
    if (generation && !failed) return { userScope, generation, mode, currency };
  } catch { /* saved chats stay read-only */ }
}

export function sameScope(a?: ChatScope, b?: ChatScope) {
  return !!a && !!b && a.userScope === b.userScope && a.generation === b.generation &&
    a.mode === b.mode && a.currency === b.currency;
}

type Exchange = { text: string; reply: string };
export type Thread = { scope?: ChatScope; id: string; title: string; updated: number; turns: Exchange[] };
function plain(value: unknown): value is string { return typeof value === 'string' && !!value.trim(); }
export function threads(): Thread[] {
  const data: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
  if (!Array.isArray(data)) throw Error('Unexpected history');
  return data.filter(t => t && plain(t.id) && plain(t.title) && Number.isSafeInteger(t.updated) &&
    Array.isArray(t.turns) && t.turns.length && t.turns.every((v: Exchange) => v && plain(v.text) && plain(v.reply)));
}
function write(list: Thread[]) {
  if (list.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  else localStorage.removeItem(HISTORY_KEY);
}
export function appendText(id: string | undefined, exchange: Exchange, scope?: ChatScope) {
  const list = threads();
  const prior = list.find(t => t.id === id && ((!scope && !t.scope) || sameScope(t.scope, scope)));
  const next = {
    scope, id: prior?.id ?? newId(), title: prior?.title ?? exchange.text.trim().replace(/\s+/g, ' ').slice(0, 72),
    updated: Date.now(), turns: [...(prior?.turns ?? []), { text: exchange.text, reply: exchange.reply }].slice(-30),
  };
  // A thread deleted in another tab cannot be recreated from in-memory turns.
  write([next, ...list.filter(t => t.id !== next.id)].slice(0, 30));
  return next.id;
}
export function renameThread(id: string, title: string) {
  if (!title.trim()) throw Error('Empty title');
  write(threads().map(t => t.id === id ? { ...t, title: title.trim().slice(0, 72) } : t));
}
export function deleteThread(id: string) { write(threads().filter(t => t.id !== id)); }
export function clearThreads() { localStorage.removeItem(HISTORY_KEY); }
