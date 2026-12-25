import { describe, expect, it } from 'vitest';
import { BACKUP_STALE_DAYS, backupAgeText, backupStatus, latestChange } from './backupStatus';
import { recordSale } from '../domain/actions';
import { clock, withItem } from '../domain/testUtils';
import { emptyData } from '../domain/types';

const NOW = Date.parse('2026-10-28T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

describe('backup reminder', () => {
  it('stays quiet while there is nothing to protect', () => {
    expect(backupStatus(emptyData(), null, NOW)).toMatchObject({ due: false, records: 0 });
  });

  it('is due as soon as something is recorded and there has never been a backup', () => {
    const { data } = withItem();
    expect(backupStatus(data, null, NOW)).toMatchObject({ due: true, reason: 'never', daysSinceBackup: null, records: 1 });
  });

  it('is not due right after a backup, even with later changes, until a week has passed', () => {
    const { data } = withItem(); // created 2026-10-28T12:00
    expect(backupStatus(data, daysAgo(0), NOW)).toMatchObject({ due: false, changedSinceBackup: false });
    expect(backupStatus(data, daysAgo(3), NOW)).toMatchObject({ due: false, changedSinceBackup: true, daysSinceBackup: 3 });
    expect(backupStatus(data, daysAgo(BACKUP_STALE_DAYS), NOW)).toMatchObject({ due: true, reason: 'stale', daysSinceBackup: BACKUP_STALE_DAYS });
  });

  it('is not due for an old backup when nothing changed since', () => {
    const { data } = withItem();
    const after = new Date(Date.parse(latestChange(data)!) + 1000).toISOString();
    expect(backupStatus(data, after, NOW + 30 * 86_400_000)).toMatchObject({ due: false, changedSinceBackup: false });
  });

  it('counts sales, adjustments and counts as changes', () => {
    const { data, item } = withItem();
    const later = recordSale(data, { itemId: item.id, quantity: 1, salePrice: 20, priceMode: 'per_unit', fees: 0, shipping: 0, otherExpenses: 0, platform: '', saleDate: '2026-10-29', notes: '' }, clock('2026-10-29T09:00:00.000Z'));
    expect(latestChange(later.data)! > latestChange(data)!).toBe(true);
  });

  it('describes the age of the last backup in plain words', () => {
    expect(backupAgeText(null, NOW)).toBe('never');
    expect(backupAgeText(daysAgo(0), NOW)).toBe('today');
    expect(backupAgeText(daysAgo(1), NOW)).toBe('yesterday');
    expect(backupAgeText(daysAgo(12), NOW)).toBe('12 days ago');
  });
});

// SP-036: "today" and "yesterday" are calendar days where the person is, not 24-hour blocks. A
// backup at 11:56 PM said "today" the next afternoon; one from two evenings ago said "yesterday".
describe('backup age by calendar day (SP-036)', () => {
  // Node's process object (this project's types are for the browser).
  const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
  const original = env.TZ;
  const inZone = (tz: string, fn: () => void) => {
    env.TZ = tz;
    try {
      fn();
    } finally {
      // Assigning undefined would set the text "undefined".
      if (original === undefined) delete env.TZ;
      else env.TZ = original;
    }
  };
  /** The stored UTC timestamp and the clock value of a wall-clock time in the current zone. */
  const wall = (t: string) => new Date(`${t}:00`);

  it('says "yesterday" the afternoon after a backup made just before midnight (Chicago)', () => {
    inZone('America/Chicago', () => {
      const backup = wall('2026-12-24T23:56').toISOString();
      expect(backupAgeText(backup, wall('2026-12-25T14:00').getTime())).toBe('yesterday');
      expect(backupAgeText(backup, wall('2026-12-24T23:59').getTime())).toBe('today');
    });
  });

  it('says "today" for a backup made just after midnight, late the same evening (Tokyo)', () => {
    inZone('Asia/Tokyo', () => {
      expect(backupAgeText(wall('2026-12-25T00:05').toISOString(), wall('2026-12-25T23:55').getTime())).toBe('today');
    });
  });

  it('counts calendar days, not 24-hour blocks, for older backups (Los Angeles)', () => {
    inZone('America/Los_Angeles', () => {
      // 33 hours, but two calendar days.
      expect(backupAgeText(wall('2026-12-23T23:00').toISOString(), wall('2026-12-25T08:00').getTime())).toBe('2 days ago');
      // 6 days and 23 hours, but a week of calendar days.
      expect(backupAgeText(wall('2026-12-18T23:00').toISOString(), wall('2026-12-25T22:00').getTime())).toBe('7 days ago');
    });
  });

  it('is not thrown by a 23-hour day when the clocks change (Chicago, March)', () => {
    inZone('America/Chicago', () => {
      expect(backupAgeText(wall('2026-03-07T12:00').toISOString(), wall('2026-03-08T11:30').getTime())).toBe('yesterday');
      expect(backupAgeText(wall('2026-03-01T12:00').toISOString(), wall('2026-03-08T12:00').getTime())).toBe('7 days ago');
    });
  });

  it('says "today" for a backup that looks later than now (the device clock was changed)', () => {
    expect(backupAgeText(new Date(NOW + 3_600_000).toISOString(), NOW)).toBe('today');
    expect(backupAgeText(new Date(NOW + 3 * 86_400_000).toISOString(), NOW)).toBe('today');
  });
});
