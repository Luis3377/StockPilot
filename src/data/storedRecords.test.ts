// SP-026: "Erase all data" was only available when there were items, sales or finished counts, so
// a customer who had only imported eBay payouts (or made Max Bid plans, logged time, set money
// aside…) couldn't erase them. It now recognizes every kind of record, and says what will go.

import { describe, expect, it } from 'vitest';
import { emptyData, type AppData } from '../domain/types';
import { startLedger } from '../domain/ledger';
import { hasStoredRecords, storedRecords } from './storedRecords';
import { previewImport, applyImport } from '../marketplace/reports';
import { createBidPlan, defaultAssumptions } from '../domain/bids';
import { addTimeEntry } from '../domain/sourcing';
import { addObligation } from '../domain/planning';
import { addItem, recordSale } from '../domain/actions';
import PAYOUTS from '../marketplace/fixtures/ebay-payouts-2026-02.csv?raw';

const clk = { now: new Date('2026-12-20T12:00:00') };

/** Every path in the empty data that holds a list, a map or an optional record. */
function containers(value: unknown, path: string[] = []): string[][] {
  if (Array.isArray(value)) return [path];
  if (value === null) return [path];
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    // An empty map (checklist decisions, year-end counts) holds records once a key is added.
    if (entries.length === 0) return [path];
    return entries.flatMap(([k, v]) => containers(v, [...path, k]));
  }
  return [];
}

function withOne(path: string[]): AppData {
  const data = structuredClone(emptyData()) as unknown as Record<string, unknown>;
  let parent = data;
  for (const key of path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
  const last = path[path.length - 1];
  const current = parent[last];
  parent[last] = Array.isArray(current) ? [{ id: 'x' }] : current === null ? { id: 'x' } : { x: { id: 'x' } };
  return data as unknown as AppData;
}

describe('which data counts as stored records (SP-026)', () => {
  it('a new or freshly erased dataset has none', () => {
    expect(hasStoredRecords(emptyData())).toBe(false);
    // Erasing starts the inventory ledger again; a started, empty ledger isn't a record.
    expect(hasStoredRecords(startLedger(emptyData(), clk))).toBe(false);
    expect(storedRecords(startLedger(emptyData(), clk))).toEqual([]);
  });

  const paths = containers(emptyData()).filter((p) => p.join('.') !== 'inventoryLedger.startedAt');
  it('covers every kind of record the data can hold', () => {
    expect(paths.length).toBeGreaterThan(30);
  });

  it.each(paths.map((p) => [p.join('.'), p] as const))('one record in %s is recognized', (_, path) => {
    const data = withOne(path);
    expect(hasStoredRecords(data)).toBe(true);
    expect(storedRecords(data).length).toBeGreaterThan(0);
  });

  it('only imported eBay payouts: recognized and listed by name (the QA repro)', () => {
    const p = previewImport(PAYOUTS, 'payouts.csv', emptyData());
    const data = applyImport(startLedger(emptyData(), clk), p, clk).data;
    expect(data.items).toHaveLength(0);
    expect(hasStoredRecords(data)).toBe(true);
    expect(storedRecords(data).map((r) => r.text)).toEqual(expect.arrayContaining(['1 imported report', '4 payouts']));
  });

  it('lists what will be erased in plain words, most important first', () => {
    let data = addItem(emptyData(), { name: 'Lamp', quantity: 2, unitCost: 5, purchaseDate: '2026-12-01' }, clk).data;
    data = recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 9, priceMode: 'total', saleDate: '2026-12-10' }, clk).data;
    data = createBidPlan(data, { name: 'Unit 4', description: '', kind: 'storage_unit', assumptions: defaultAssumptions() }, clk).data;
    data = addTimeEntry(data, { date: '2026-12-10', minutes: 30, activity: 'sourcing', links: [], split: 'equal' }, clk).data;
    data = addObligation(data, { description: 'Tax', category: 'tax_payment', dueDate: '2027-04-15', amount: 100, recurrence: 'none', endDate: null, reserveCategoryId: null }, clk).data;
    const texts = storedRecords(data).map((r) => r.text);
    expect(texts.slice(0, 2)).toEqual(['1 item', '1 sale']);
    expect(texts).toEqual(expect.arrayContaining(['1 Max Bid plan', '1 time entry', '1 planned expense']));
  });
});
