import { newId } from '../../domain/ids';

// This is a local reading copy. Neither the signed API history nor tool
// arguments, draft objects, voice captions or consent live in this store.
export const HISTORY_KEY = 'stockpilot.ask.demo.text.v1';
type Exchange = { text: string; reply: string };
export type Thread = { id: string; title: string; updated: number; turns: Exchange[] };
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
export function appendText(id: string | undefined, exchange: Exchange) {
  const list = threads();
  const prior = list.find(t => t.id === id);
  const next = {
    id: prior?.id ?? newId(), title: prior?.title ?? exchange.text.trim().replace(/\s+/g, ' ').slice(0, 72),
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
