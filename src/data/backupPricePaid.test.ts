// Backups of lots split by price paid: they round-trip exactly, and older builds refuse them
// instead of loading them as split by resale estimates.

import { describe, expect, it } from 'vitest';
import { BACKUP_VERSION, backupVersionFor, createBackup, parseBackup } from './backup';
import { recordSale } from '../domain/actions';
import { applyLotEdit, createLot, type LotInput } from '../domain/lots';
import { defaultSettings, emptyData, type AppData } from '../domain/types';
import { clock } from '../domain/testUtils';

const receipt = (method: LotInput['method'], adjust = false): LotInput => ({
  name: 'Thrift store receipt',
  purchasePrice: 40,
  extraCosts: [{ label: 'Sales tax', amount: 4 }],
  purchaseDate: '2026-10-01',
  source: 'Northside Thrift',
  notes: '',
  method,
  lines: [
    { name: 'Lamp', quantity: 1, estimatedUnitValue: null, pricePaid: method === 'price_paid' ? 10 : null, ...(adjust ? { adjustedCost: 12 } : {}) },
    { name: 'Jacket', quantity: 3, estimatedUnitValue: 25, pricePaid: method === 'price_paid' ? 30 : null, ...(adjust ? { adjustedCost: 32 } : {}) },
  ],
});

/** What a build from before price paid does with a backup's version (281d57b and 12e628e). */
const olderBuildRefuses = (file: { version: unknown }) => typeof file.version !== 'number' || file.version > 1;

const roundTrip = (data: AppData) => {
  const file = createBackup('real', defaultSettings(), data, []);
  return { file, parsed: parseBackup(JSON.stringify(file)) };
};

describe('backups with a lot split by price paid', () => {
  it('round-trip exactly: method, prices, costs set by hand and the history of a price change', () => {
    const made = createLot(emptyData(), receipt('price_paid', true), clock());
    const sold = recordSale(made.data, { itemId: made.items[1].id, quantity: 1, salePrice: 40, priceMode: 'per_unit', fees: 0, shipping: 0, otherExpenses: 0, saleDate: '2026-10-20' }, clock());
    const lot = made.lot;
    const edited = applyLotEdit(
      sold.data,
      lot.id,
      {
        name: lot.name,
        purchasePrice: lot.purchasePrice,
        extraCosts: lot.extraCosts.map((c) => ({ label: c.label, amount: c.amount })),
        purchaseDate: lot.purchaseDate,
        source: lot.source,
        notes: lot.notes,
        method: 'price_paid',
        estimates: {},
        prices: { [lot.lines[0].id]: 20 },
      },
      'Misread the lamp price',
      clock(),
    ).data;
    const { file, parsed } = roundTrip(edited);
    expect(file.version).toBe(2);
    expect(parsed.problems).toEqual([]);
    expect(parsed.data.lots).toEqual(edited.lots);
    expect(parsed.data.lots[0].history.map((h) => h.lines.length)).toEqual([2, 2]);
    expect(parsed.data.lots[0].history[1].lines[0]).toMatchObject({ previousPricePaid: 10, newPricePaid: 20 });
    expect(parsed.data.items).toEqual(edited.items);
  });

  it('are version 2, which every older build refuses with “made by a newer version”', () => {
    const { data } = createLot(emptyData(), receipt('price_paid'), clock());
    expect(backupVersionFor(data)).toBe(2);
    expect(olderBuildRefuses(createBackup('real', defaultSettings(), data, []))).toBe(true);
  });

  it('stay version 2 while the history mentions price paid, even after switching the split', () => {
    const made = createLot(emptyData(), receipt('price_paid'), clock());
    const lot = made.lot;
    const switched = applyLotEdit(
      made.data,
      lot.id,
      { name: lot.name, purchasePrice: 40, extraCosts: [{ label: 'Sales tax', amount: 4 }], purchaseDate: lot.purchaseDate, source: lot.source, notes: '', method: 'equal', estimates: {}, prices: { [lot.lines[0].id]: null, [lot.lines[1].id]: null } },
      '',
      clock(),
    ).data;
    expect(switched.lots[0].lines.every((l) => l.pricePaid === undefined)).toBe(true);
    expect(backupVersionFor(switched)).toBe(2);
  });
});

describe('every other backup is unchanged', () => {
  it('a lot split by estimates or equally is version 1, readable by every build, and gains no new fields', () => {
    for (const method of ['relative_value', 'equal'] as const) {
      const input = receipt(method);
      if (method === 'relative_value') input.lines[0].estimatedUnitValue = 15;
      const { data } = createLot(emptyData(), input, clock());
      const { file, parsed } = roundTrip(data);
      expect(file.version).toBe(1);
      expect(olderBuildRefuses(file)).toBe(false);
      expect(parsed.data.lots).toEqual(data.lots);
      expect(Object.keys(parsed.data.lots[0].lines[0]).sort()).toEqual(['allocatedCost', 'estimateSource', 'estimatedUnitValue', 'id', 'itemId', 'itemName', 'quantity']);
    }
    expect(backupVersionFor(emptyData())).toBe(1);
  });

  it('this build reads versions 1 and 2 and still refuses anything newer', () => {
    expect(BACKUP_VERSION).toBe(2);
    expect(() => parseBackup(JSON.stringify({ format: 'stockpilot-backup', version: 3 }))).toThrow('newer version');
  });

  it('a damaged price is refused, never loaded as something else', () => {
    const { data } = createLot(emptyData(), receipt('price_paid'), clock());
    const file = JSON.parse(JSON.stringify(createBackup('real', defaultSettings(), data, [])));
    file.data.lots[0].lines[0].pricePaid = -10;
    expect(() => parseBackup(JSON.stringify(file))).toThrow('"pricePaid" can\'t be below 0');
  });
});
