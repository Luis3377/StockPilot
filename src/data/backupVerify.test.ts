import { describe, expect, it } from 'vitest';
import { countRecords, createBackup, parseBackup, verifyBackup } from './backup';
import { buildDemoData } from './demo';
import { startLedger } from '../domain/ledger';
import { linkToSession } from '../domain/sourcing';
import { defaultSettings } from '../domain/types';

const PHOTO = 'data:image/jpeg;base64,AAAA';

describe('verifyBackup: every backup is read back as Restore would before it counts as saved', () => {
  // The full sample business (marketplace reports, closes, year-end…) is checked through the real
  // Backup button in e2e/beta-tools.spec.ts.

  it('the demo, with photos, reads back identically', () => {
    const data = startLedger(buildDemoData());
    expect(data.lots.length && data.bidPlans.length && data.sourcing.sources.length).toBeTruthy();
    data.items[0] = { ...data.items[0], photoIds: ['p1'] };
    const file = createBackup('demo', defaultSettings(), data, [{ id: 'p1', full: PHOTO, thumb: PHOTO, dataset: 'demo', createdAt: '2026-01-01T00:00:00Z' } as never]);
    expect(file.photos).toHaveLength(1);
    expect(verifyBackup(file, JSON.stringify(file))).toEqual({ ok: true, problems: [] });
  });

  it('an item saved by the form with no trip (sessionId: null) reads back identically (SP-015)', () => {
    // The item form unlinks with null; Restore reads that back as "no trip" (the key is dropped).
    let data = startLedger(buildDemoData());
    data = linkToSession(data, 'item', data.items[0].id, null);
    expect(data.items[0].sessionId).toBeNull();
    const file = createBackup('real', defaultSettings(), data, []);
    expect(verifyBackup(file, JSON.stringify(file))).toEqual({ ok: true, problems: [] });
  });

  it('still catches a value that would really change on the way back', () => {
    const data = startLedger(buildDemoData());
    const file = createBackup('real', defaultSettings(), data, []);
    const text = JSON.stringify(file).replace(`"name":${JSON.stringify(data.items[0].name)}`, '"name":"Changed on the way"');
    expect(verifyBackup(file, text).ok).toBe(false);
  });

  it('reports a file that lost records or photos on the way', () => {
    const data = startLedger(buildDemoData());
    const settings = defaultSettings();
    data.items[0] = { ...data.items[0], photoIds: ['p1'] };
    const file = createBackup('real', settings, data, [{ id: 'p1', full: PHOTO, thumb: PHOTO, dataset: 'real', createdAt: '2026-01-01T00:00:00Z' } as never]);
    const broken = JSON.parse(JSON.stringify(file));
    broken.data.snapshots = [{ date: 'not a date', value: 10 }]; // skipped on restore
    file.data = { ...file.data, snapshots: [] };
    broken.photos[0].full = 'not an image';
    const check = verifyBackup(file, JSON.stringify(broken));
    expect(check.ok).toBe(false);
    expect(check.problems).toContain('1 value snapshot in the file is damaged and can’t be restored');
    expect(check.problems).toContain('1 photo is missing from the file (those items are restored without it)');
    expect(check.problems).toContain('1 photo(s) couldn’t be read back');
  });

  it('a damaged sale makes the whole file unreadable (money records are never skipped)', () => {
    const data = startLedger(buildDemoData());
    const settings = defaultSettings();
    const file = createBackup('real', settings, data, []);
    const broken = JSON.parse(JSON.stringify(file));
    broken.data.sales[0].id = 42;
    expect(verifyBackup(file, JSON.stringify(broken))).toEqual({ ok: false, problems: ['Sale 1: "id" must be text'] });
  });

  it('reports a file that is not JSON at all', () => {
    const data = startLedger(buildDemoData());
    const settings = defaultSettings();
    const file = createBackup('real', settings, data, []);
    expect(verifyBackup(file, JSON.stringify(file).slice(0, 500))).toEqual({ ok: false, problems: ['the saved file couldn’t be read back (it may be incomplete)'] });
  });
});

describe('parseBackup problems (shown before restoring or when checking a file)', () => {
  it('an Oct 28-style backup (six fields, nothing else) has no problems', () => {
    const old = {
      format: 'stockpilot-backup',
      version: 1,
      app: 'StockPilot',
      exportedAt: '2026-10-28T12:00:00.000Z',
      dataset: 'real',
      settings: { onboarded: true, mode: 'reseller' },
      data: { schemaVersion: 1, items: [], sales: [], adjustments: [], countDraft: null, countHistory: [], snapshots: [] },
      photos: [],
    };
    expect(parseBackup(JSON.stringify(old)).problems).toEqual([]);
  });

  it('counts records by kind, one level deep, without reading their contents', () => {
    const data = startLedger(buildDemoData());
    const counts = countRecords(data);
    expect(counts.items).toBe(data.items.length);
    expect(counts['sourcing.trips' as keyof typeof counts] ?? counts['sourcing.sessions']).toBeGreaterThan(0);
    expect(Object.values(counts).every((n) => Number.isInteger(n))).toBe(true);
  });
});
