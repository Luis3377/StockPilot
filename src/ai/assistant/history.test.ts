import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { chatScope, sameScope, changeGeneration, appendText, clearThreads, deleteThread, HISTORY_KEY, renameThread, threads } from './history';

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('bounds both the number of saved chats and the exchanges in each', () => {
  const question = (n: number) => ({ text: String(n), reply: 'ok', tool: 'private' });
  let last = '';
  for (let i = 0; i < 31; i++) last = appendText(undefined, question(i));
  expect(threads()).toHaveLength(30);
  expect(threads().at(-1)?.title).toBe('1');
  renameThread(last, '  Orders  ');
  for (let i = 31; i <= 60; i++) appendText(last, question(i));
  const latest = threads()[0];
  expect(latest.title).toBe('Orders');
  expect(latest.turns).toHaveLength(30);
  expect(latest.turns[0]).toEqual({ text: '31', reply: 'ok' });
  expect(localStorage.getItem(HISTORY_KEY)).not.toContain('private');
});

it('does not reconstruct a deleted thread from a stale tab', () => {
  const prior = appendText(undefined, { text: 'old', reply: 'old' });
  deleteThread(prior);
  const id = appendText(prior, { text: 'new', reply: 'new' });
  expect(id).not.toBe(prior);
  expect(threads()[0].turns).toEqual([{ text: 'new', reply: 'new' }]);
});

it('can clear unreadable history without touching other browser data', () => {
  localStorage.setItem('other', 'keep');
  localStorage.setItem(HISTORY_KEY, '{');
  expect(threads).toThrow();
  clearThreads();
  expect(threads()).toEqual([]);
  expect(localStorage.getItem('other')).toBe('keep');
});

it('requires a matching person, demo generation, mode and currency to continue', () => {
  const scope = chatScope('A'.repeat(22),'reseller','USD')!;
  appendText(undefined,{text:'old',reply:'old'},scope);
  const prior = threads()[0].scope;
  expect(sameScope(prior,chatScope(scope.userScope,'reseller','USD'))).toBe(true);
  for (const mismatch of [undefined,{...scope,userScope:'B'.repeat(22)},{...scope,mode:'collector'},{...scope,currency:'EUR'}])
    expect(sameScope(prior,mismatch)).toBe(false);
  changeGeneration();
  expect(sameScope(prior,chatScope(scope.userScope,'reseller','USD'))).toBe(false);
  expect(threads()).toHaveLength(1);
});
