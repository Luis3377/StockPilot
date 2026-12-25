// A CSS grid with columns set only from a breakpoint up (e.g. "grid lg:grid-cols-2") has no column
// template on phones, so its single column grows to its widest content and the page scrolls
// sideways (a Max Bid plan was 375 px wide on a 320 px phone, a payout page 327 px). A base
// "grid-cols-1" (minmax(0, 1fr)) keeps the column to the screen width.

import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(['../**/*.tsx'], { query: '?raw', import: 'default', eager: true });

function offenders(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{cn\(([^)]*)\))/g)) {
    const cls = m[1] ?? m[2] ?? m[3] ?? '';
    const toks = cls.split(/[\s'",]+/);
    if (toks.includes('grid') && toks.some((t) => /^(sm|md|lg|xl):grid-cols-/.test(t)) && !toks.some((t) => t.startsWith('grid-cols-'))) found.push(cls.trim());
  }
  return found;
}

describe('grids fit a phone screen', () => {
  it('finds the pattern it guards against', () => {
    expect(offenders('<div className="grid gap-4 lg:grid-cols-2">')).toHaveLength(1);
    expect(offenders('<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">')).toHaveLength(0);
    expect(offenders('<div className="grid grid-cols-2 gap-4">')).toHaveLength(0);
  });

  it('every grid with breakpoint columns also sets its phone columns', () => {
    const bad = Object.entries(sources).flatMap(([file, text]) => offenders(text).map((c) => `${file}: ${c}`));
    expect(bad).toEqual([]);
  });
});
