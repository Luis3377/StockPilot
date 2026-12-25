// SP-019 / SP-020: calendar dates must be the person's local date, in every time zone.
//
// Timestamps are stored in UTC ("2027-01-01T03:00:00.000Z"). Cutting the first ten characters off
// gives the UTC date, which is tomorrow's date every evening in the Americas (after 6 PM Central,
// 4 PM Pacific) and yesterday's date every morning in Asia and the Pacific. The default unit test
// run is in UTC, where both dates agree, which is why this went unnoticed (QA, 2026-12-25).
//
// Each test here switches the process time zone (Node applies `process.env.TZ` straight away) and
// builds its clock from the local wall-clock time a person there would see.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween, localDate, periodRange, todayISO } from './dates';
import { localDate as ledgerLocalDate } from './ledger';
import { acquiredDate } from './calc';
import { addItem, adjustQuantity } from './actions';
import { startTimer, stopTimer } from './sourcing';
import { discrepancySection } from '../insights/rules';
import { sourcingReport } from '../insights/sourcing';
import { defaultSettings, emptyData } from './types';

const ZONES = [
  'UTC',
  'America/Chicago',
  'America/Los_Angeles',
  'America/New_York',
  'Pacific/Honolulu',
  'Pacific/Pago_Pago', // UTC−11
  'Europe/London',
  'Asia/Kolkata', // UTC+5:30
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland', // UTC+13 in December
  'Pacific/Kiritimati', // UTC+14
] as const;

// Node's process object (this project's types are for the browser).
declare const process: { env: Record<string, string | undefined> };

const original = process.env.TZ;

function useZone(tz: string) {
  beforeAll(() => {
    process.env.TZ = tz;
  });
  afterAll(() => {
    // Assigning undefined would set the text "undefined".
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
}

/** The instant that reads `wall` ("2026-12-31T21:00") on a clock in the current zone. */
const local = (wall: string) => new Date(wall.length === 16 ? `${wall}:00` : wall);
const at = (wall: string) => ({ now: local(wall) });

/** What a calendar in `tz` shows for an instant, worked out independently of the app. */
function calendarIn(tz: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

describe.each(ZONES)('local calendar dates in %s', (tz) => {
  useZone(tz);

  it('reads the zone it was told to', () => {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(tz === 'Asia/Kolkata' ? ['Asia/Kolkata', 'Asia/Calcutta'] : [tz]).toContain(resolved);
  });

  it('turns every hour of New Year’s Eve and Day into the date a calendar there shows', () => {
    for (let h = -30; h <= 30; h += 1) {
      const instant = new Date(Date.UTC(2026, 11, 31, 12 + h, 7));
      expect(localDate(instant.toISOString())).toBe(calendarIn(tz, instant));
    }
  });

  it('leaves a calendar date as it is', () => {
    expect(localDate('2026-12-31')).toBe('2026-12-31');
    expect(localDate('2027-01-01')).toBe('2027-01-01');
    expect(ledgerLocalDate('2026-12-31')).toBe('2026-12-31');
  });

  it('times late in the evening and early in the morning keep their own date (SP-019)', () => {
    for (const [wall, date] of [
      ['2026-12-31T21:00', '2026-12-31'],
      ['2026-12-31T23:59', '2026-12-31'],
      ['2027-01-01T00:01', '2027-01-01'],
      ['2027-01-01T06:00', '2027-01-01'],
      ['2026-11-30T22:30', '2026-11-30'],
      ['2026-12-01T05:00', '2026-12-01'],
    ] as const) {
      expect(localDate(local(wall).toISOString())).toBe(date);
      expect(todayISO(local(wall))).toBe(date);
    }
  });

  it('the sourcing timer saves the day it was started, and counts in that month and year (SP-019)', () => {
    let data = startTimer(emptyData(), { activity: 'sourcing', links: [] }, at('2026-12-31T21:00'));
    const r = stopTimer(data, at('2026-12-31T21:45'));
    expect(r.entry!.date).toBe('2026-12-31');
    data = r.data;
    const settings = defaultSettings();
    const dec = sourcingReport(data, settings, { range: periodRange('this_month', '2026-12-31'), today: '2026-12-31' });
    expect(dec.totals.hours).toBe(0.75);
    const year = sourcingReport(data, settings, { range: periodRange('this_year', '2026-12-31'), today: '2026-12-31' });
    expect(year.totals.hours).toBe(0.75);
    const jan = sourcingReport(data, settings, { range: periodRange('this_month', '2027-01-01'), today: '2027-01-01' });
    expect(jan.totals.hours).toBe(0);
  });

  it('a timer started early on New Year’s Day belongs to the new year (SP-019)', () => {
    const data = startTimer(emptyData(), { activity: 'sourcing', links: [] }, at('2027-01-01T07:30'));
    expect(stopTimer(data, at('2027-01-01T08:00')).entry!.date).toBe('2027-01-01');
  });

  it('an item added in the evening without a purchase date is dated that day (SP-020)', () => {
    const { item } = addItem(emptyData(), { name: 'Lamp', quantity: 1, unitCost: 5 }, at('2026-12-31T21:30'));
    expect(acquiredDate({ ...item, purchaseDate: null })).toBe('2026-12-31');
  });

  it('a count difference from the evening of the 90th day back is left out of the last 90 days (SP-020)', () => {
    let data = addItem(emptyData(), { name: 'Mug', quantity: 5, unitCost: 4, purchaseDate: '2026-09-01' }, at('2026-09-01T12:00')).data;
    const id = data.items[0].id;
    // 90 days before Dec 30 is Oct 1. A loss recorded at 9 PM on Sep 30 is outside the window,
    // one recorded at 9 PM on Oct 1 is inside it.
    data = adjustQuantity(data, id, 4, 'Broken', at('2026-09-30T21:00')).data;
    expect(discrepancySection(data, defaultSettings(), '2026-12-30').findings).toHaveLength(0);
    data = adjustQuantity(data, id, 3, 'Broken', at('2026-10-01T21:00')).data;
    expect(discrepancySection(data, defaultSettings(), '2026-12-30').findings).toHaveLength(1);
  });

  it('month-end and year-end periods use the local date', () => {
    expect(periodRange('this_month', todayISO(local('2026-12-31T23:30')))).toMatchObject({ start: '2026-12-01', end: '2026-12-31' });
    expect(periodRange('this_year', todayISO(local('2026-12-31T23:30')))).toMatchObject({ start: '2026-01-01', end: '2026-12-31' });
    expect(periodRange('this_month', todayISO(local('2027-01-01T00:30')))).toMatchObject({ start: '2027-01-01', end: '2027-01-01' });
    expect(periodRange('last_month', '2027-01-01')).toMatchObject({ start: '2026-12-01', end: '2026-12-31' });
    expect(periodRange('last_year', '2027-01-01')).toMatchObject({ start: '2026-01-01', end: '2026-12-31' });
    expect(periodRange('this_month', '2028-02-29')).toMatchObject({ start: '2028-02-01', end: '2028-02-29' });
  });

  it('day and month arithmetic is not thrown off by daylight saving changes', () => {
    // US: Mar 8 and Nov 1, 2026. Europe: Mar 29 and Oct 25, 2026. Australia/NZ: Apr 5 and Sep 27/Oct 4, 2026.
    for (const [from, to, days] of [
      ['2026-03-07', '2026-03-09', 2],
      ['2026-10-31', '2026-11-02', 2],
      ['2026-03-28', '2026-03-30', 2],
      ['2026-10-24', '2026-10-26', 2],
      ['2026-04-04', '2026-04-06', 2],
      ['2026-09-26', '2026-09-28', 2],
      ['2026-01-01', '2027-01-01', 365],
      ['2028-01-01', '2029-01-01', 366],
    ] as const) {
      expect(daysBetween(from, to)).toBe(days);
      expect(addDays(from, days)).toBe(to);
    }
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(addMonths('2026-10-31', 1)).toBe('2026-11-30');
    expect(addMonths('2026-03-08', 1)).toBe('2026-04-08');
  });
});

describe('daylight saving changes in America/Chicago', () => {
  useZone('America/Chicago');

  it('the repeated hour when clocks go back keeps the same date', () => {
    // Nov 1, 2026: 1:30 AM happens twice (CDT, then CST).
    expect(localDate('2026-11-01T06:30:00.000Z')).toBe('2026-11-01'); // 1:30 AM CDT
    expect(localDate('2026-11-01T07:30:00.000Z')).toBe('2026-11-01'); // 1:30 AM CST
    expect(localDate('2026-11-02T05:59:00.000Z')).toBe('2026-11-01'); // 11:59 PM CST
    expect(localDate('2026-11-02T06:00:00.000Z')).toBe('2026-11-02');
  });

  it('the skipped hour when clocks go forward keeps the same date', () => {
    // Mar 8, 2026: 2:00–2:59 AM doesn't happen.
    expect(localDate('2026-03-08T07:59:00.000Z')).toBe('2026-03-08'); // 1:59 AM CST
    expect(localDate('2026-03-08T08:00:00.000Z')).toBe('2026-03-08'); // 3:00 AM CDT
    expect(localDate('2026-03-09T04:59:00.000Z')).toBe('2026-03-08'); // 11:59 PM CDT
  });

  it('a timer running across the change is dated the day it started', () => {
    const data = startTimer(emptyData(), { activity: 'sourcing', links: [] }, { now: new Date('2026-11-02T04:30:00.000Z') }); // 10:30 PM Nov 1
    const r = stopTimer(data, { now: new Date('2026-11-02T06:30:00.000Z') }); // 12:30 AM Nov 2
    expect(r.entry).toMatchObject({ date: '2026-11-01', minutes: 120 });
  });
});
