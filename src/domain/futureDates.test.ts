// SP-021: sales, purchases and logged work can't be dated after today (the local date), because a
// future-dated record silently drops out of "This month" and "This year" while still counting in
// "All time". Existing future-dated records still open and can be edited without changing their
// date, and planning (planned expenses, reserves, Max Bid plans) keeps future dates.

import { describe, expect, it } from 'vitest';
import { addItem, recordSale, setItemPurchaseDate, updateItem, updateSale } from './actions';
import { createLot, planLotEdit, type LotInput } from './lots';
import { addTimeEntry, createSession, updateTimeEntry } from './sourcing';
import { addObligation } from './planning';
import { emptyData, type AppData } from './types';
import { previewInventoryImport } from '../csv/inventoryImport';

const TODAY = '2026-12-25';
/** Noon local time on TODAY. */
const clk = { now: new Date(`${TODAY}T12:00:00`) };
const late = { now: new Date(`${TODAY}T23:59:00`) };

const itemInput = (over: object = {}) => ({ name: 'Lamp', quantity: 2, unitCost: 10, ...over });

function withItem(over: object = {}): AppData {
  return addItem(emptyData(), itemInput({ purchaseDate: '2026-12-01', ...over }), clk).data;
}

const fieldsOf = (fn: () => unknown): Record<string, string> => {
  try {
    fn();
  } catch (e) {
    return (e as { fields: Record<string, string> }).fields;
  }
  throw new Error('expected a refusal');
};

describe('future dates are refused for records of what happened (SP-021)', () => {
  it('a sale dated tomorrow is refused, with today’s date in the message', () => {
    const data = withItem();
    const f = fieldsOf(() => recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: '2026-12-26' }, clk));
    expect(f.saleDate).toBe('The sale date can’t be in the future. Today is Dec 25, 2026.');
    expect(fieldsOf(() => recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: '2027-03-01' }, clk)).saleDate).toMatch(/can’t be in the future/);
  });

  it('a sale dated today is fine, even late in the evening', () => {
    const data = withItem();
    expect(recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: TODAY }, late).sale.saleDate).toBe(TODAY);
  });

  it('a purchase date after today is refused on new and edited items', () => {
    expect(fieldsOf(() => addItem(emptyData(), itemInput({ purchaseDate: '2026-12-26' }), clk)).purchaseDate).toBe('The purchase date can’t be in the future. Today is Dec 25, 2026.');
    const data = withItem();
    const item = data.items[0];
    expect(fieldsOf(() => updateItem(data, item.id, { ...item, purchaseDate: '2027-01-02' }, {}, clk)).purchaseDate).toMatch(/can’t be in the future/);
    expect(() => setItemPurchaseDate(data, item.id, '2027-01-02', clk)).toThrow(/can’t be in the future/);
    expect(addItem(emptyData(), itemInput({ purchaseDate: TODAY }), late).item.purchaseDate).toBe(TODAY);
  });

  it('a bulk lot bought after today is refused, when created or edited', () => {
    const input: LotInput = { name: 'Box', purchasePrice: 50, extraCosts: [], purchaseDate: '2026-12-31', source: '', notes: '', method: 'relative_value', lines: [{ name: 'A', quantity: 1, estimatedUnitValue: 80 }] };
    expect(fieldsOf(() => createLot(emptyData(), input, clk)).purchaseDate).toMatch(/can’t be in the future/);
    const { data, lot } = createLot(emptyData(), { ...input, purchaseDate: '2026-12-20' }, clk);
    const edit = { name: lot.name, purchasePrice: 50, extraCosts: [], purchaseDate: '2026-12-31', source: '', notes: '', method: lot.method, estimates: {} };
    expect(fieldsOf(() => planLotEdit(data, lot.id, edit, clk)).purchaseDate).toMatch(/can’t be in the future/);
    // A lot saved with a future date before this check can still be edited without moving it.
    const legacy = { ...data, lots: data.lots.map((l) => ({ ...l, purchaseDate: '2027-01-10' })) };
    expect(() => planLotEdit(legacy, lot.id, { ...edit, purchaseDate: '2027-01-10', notes: 'Kept' }, clk)).not.toThrow();
  });

  it('time logged and trips taken after today are refused', () => {
    expect(fieldsOf(() => addTimeEntry(emptyData(), { date: '2026-12-26', minutes: 30, activity: 'sourcing', links: [], split: 'equal' }, clk)).date).toMatch(/can’t be in the future/);
    expect(fieldsOf(() => createSession(emptyData(), { name: 'Estate sale', date: '2026-12-26', sourceIds: [], expenses: [], split: null }, clk)).date).toMatch(/can’t be in the future/);
  });

  it('a CSV row with a future purchase date is listed as a problem before importing', () => {
    const p = previewInventoryImport('name,quantity,unit_cost,purchase_date\nA,1,5,2026-12-24\nB,1,5,2027-01-15', emptyData(), TODAY);
    expect(p.rows.map((r) => r.input.name)).toEqual(['A']);
    expect(p.errors).toEqual([{ rowNumber: 3, messages: ['Purchase date "2027-01-15" is in the future. Today is Dec 25, 2026.'] }]);
  });
});

describe('existing future-dated records are kept and stay editable (SP-021)', () => {
  // Saved before this check existed (or restored from a backup).
  function legacy(): AppData {
    let data = withItem({ purchaseDate: '2026-12-01' });
    data = recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: '2026-12-20' }, clk).data;
    return {
      ...data,
      items: data.items.map((i) => ({ ...i, purchaseDate: '2027-02-01' })),
      sales: data.sales.map((s) => ({ ...s, saleDate: '2027-03-01' })),
    };
  }

  it('editing other details of a future-dated sale keeps its date', () => {
    const data = legacy();
    const sale = data.sales[0];
    const r = updateSale(data, sale.id, { itemId: sale.itemId, quantity: 1, salePrice: 25, priceMode: 'total', saleDate: sale.saleDate, dateException: 'Preorder' }, clk);
    expect(r.sale).toMatchObject({ saleDate: '2027-03-01', salePrice: 25 });
  });

  it('moving a future-dated sale to another future date is refused; moving it to a real date works', () => {
    const data = legacy();
    const sale = data.sales[0];
    expect(fieldsOf(() => updateSale(data, sale.id, { itemId: sale.itemId, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: '2027-04-01' }, clk)).saleDate).toMatch(/can’t be in the future/);
    expect(updateSale(data, sale.id, { itemId: sale.itemId, quantity: 1, salePrice: 20, priceMode: 'total', saleDate: '2026-12-20', dateException: 'x' }, clk).sale.saleDate).toBe('2026-12-20');
  });

  it('editing other details of an item with a future purchase date keeps the date', () => {
    const data = legacy();
    const item = data.items[0];
    expect(updateItem(data, item.id, { ...item, name: 'Brass lamp' }, {}, clk).item).toMatchObject({ name: 'Brass lamp', purchaseDate: '2027-02-01' });
  });

  it('a time entry dated in the future can still be edited without changing its date', () => {
    let data = addTimeEntry(emptyData(), { date: '2026-12-20', minutes: 30, activity: 'sourcing', links: [], split: 'equal' }, clk).data;
    data = { ...data, sourcing: { ...data.sourcing, timeEntries: data.sourcing.timeEntries.map((e) => ({ ...e, date: '2027-01-05' })) } };
    const id = data.sourcing.timeEntries[0].id;
    expect(updateTimeEntry(data, id, { date: '2027-01-05', minutes: 45, activity: 'sourcing', links: [], split: 'equal' }, clk).entry).toMatchObject({ date: '2027-01-05', minutes: 45 });
  });
});

describe('planning keeps future dates (SP-021)', () => {
  it('a planned expense can be due next year', () => {
    const r = addObligation(emptyData(), { description: 'Sales tax', category: 'tax_payment', dueDate: '2027-04-15', amount: 300, recurrence: 'none', endDate: null, reserveCategoryId: null }, clk);
    expect(r.data.planning.obligations[0].dueDate).toBe('2027-04-15');
  });
});
