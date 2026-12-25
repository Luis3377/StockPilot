// Guard for SP-019 / SP-020. Timestamps are stored in UTC, so cutting a date, month or year out of
// one with slice/substring gives the wrong day in the evening (Americas) or morning (Asia, Pacific).
// Use localDate() from domain/dates.ts instead. This test reads the source and fails if the pattern
// comes back.

import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/testUtils.ts', '!../**/closeFixture.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** A timestamp field (createdAt, updatedAt, at, takenAt…) or an adjustment's timestamp `date`, then a cut. */
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'timestamp field sliced', re: /\b(?:[a-z][A-Za-z]*At|at)\s*\??\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*(?:4|7|10)\s*\)/ },
  { name: 'toISOString() cut to a date', re: /toISOString\(\)\s*\.\s*(?:slice|substring|substr|split)\(/ },
  { name: 'a `date` cut to ten characters (calendar dates are already ten)', re: /\.date\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)/ },
];

describe('no UTC calendar dates (SP-019, SP-020)', () => {
  it('reads the app’s source files', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(Object.keys(sources)).toContain('./sourcing.ts'); // src/domain/sourcing.ts
    expect(Object.keys(sources)).toContain('../insights/rules.ts');
  });

  it.each(PATTERNS)('no $name', ({ re }) => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, i) => {
        if (re.test(line)) hits.push(`${file.replace(/^\.\.\//, 'src/').replace(/^\.\//, 'src/domain/')}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
