import { describe, expect, it } from 'vitest';
import { buildDiagnostics, recentProblems, recordProblem, redact, type DiagnosticsInput } from './diagnostics';
import { buildDemoData } from '../data/demo';
import { startLedger } from '../domain/ledger';
import { defaultSettings } from '../domain/types';

const input = (over: Partial<DiagnosticsInput> = {}): DiagnosticsInput => ({
  version: '0.1.0',
  build: 'abc1234-xyz',
  builtAt: '2026-12-20T10:00:00.000Z',
  channel: 'beta',
  scanner: false,
  settings: { ...defaultSettings(), onboarded: true, lastBackupAt: '2026-12-18T09:41:12.000Z' },
  dataset: 'real',
  storageKind: 'indexeddb',
  persistGranted: true,
  data: startLedger(buildDemoData()),
  env: { userAgent: 'TestBrowser/1.0', language: 'en-US', viewport: '390×664', screen: '390×844 @3x', installed: false, online: true, utcOffsetMinutes: 300, darkScheme: false },
  problems: [],
  now: new Date('2026-12-20T12:00:00.000Z'),
  ...over,
});

describe('Copy diagnostics', () => {
  it('says how many records there are, never what they are', () => {
    const d = input();
    const text = buildDiagnostics(d);
    expect(text).toContain(`items ${d.data.items.length}`);
    expect(text).toContain(`sales ${d.data.sales.length}`);
    expect(text).toContain('App: version 0.1.0, build abc1234-xyz (2026-12-20), beta');
    expect(text).toContain('time zone: UTC-05:00');
    expect(text).toContain('Last backup: 2026-12-18'); // the date only
    expect(text).not.toContain('09:41');
    // No record contents: names, notes, sources, lots, plans, amounts or currency figures.
    const secrets = [
      ...d.data.items.flatMap((i) => [i.name, i.notes, i.sku, i.location].filter((v): v is string => typeof v === 'string' && v.length > 2)),
      ...d.data.lots.map((l) => l.name),
      ...d.data.bidPlans.map((p) => p.name),
      ...d.data.sourcing.sources.map((s) => s.name),
      ...d.data.sales.flatMap((s) => [s.itemName, s.salePrice.toFixed(2)]),
    ];
    expect(secrets.length).toBeGreaterThan(10);
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/\$\s?\d/);
  });

  it('shows recent problems with quoted text and numbers removed', () => {
    expect(redact(`Cannot read properties of undefined (reading 'Levi\u2019s 501')`)).toBe('Cannot read properties of undefined (reading "…")');
    expect(redact('Not enough stock: 12 left of “Nintendo Switch”, costing 199.99')).toBe('Not enough stock: # left of "…", costing #');
    const text = buildDiagnostics(input({ problems: [{ at: '2026-12-20T11:00:00.000Z', area: 'screen', message: 'TypeError: x is not a function' }] }));
    expect(text).toContain('[screen] TypeError: x is not a function');
  });

  it('keeps only the last five problems', () => {
    for (let i = 0; i < 7; i++) recordProblem('page', new Error(`boom "${i}"`));
    const list = recentProblems();
    expect(list).toHaveLength(5);
    expect(list.every((p) => p.message === 'Error: boom "…"')).toBe(true);
  });
});
