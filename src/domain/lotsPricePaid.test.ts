// Splitting a lot by price paid (receipts and invoices), and costs set by hand before saving.
// Approved by the owner on 2026-12-27: proportional by price paid is the default for receipts and
// invoices, equal splitting stays for bulk buys without prices, and the person can adjust lines.

import { describe, expect, it } from 'vitest';
import { recordSale, type SaleInput } from './actions';
import {
  applyLotEdit,
  createLot,
  lotEditErrors,
  lotInputErrors,
  planLotEdit,
  previewLot,
  pricePaidForLine,
  type LotEditInput,
  type LotInput,
  type LotLineInput,
} from './lots';
import { multiplyMoney, toCents } from './money';
import { emptyData, type AppData, type Lot } from './types';
import { clock } from './testUtils';

const line = (name: string, quantity: number, pricePaid: number | null | undefined, extra: Partial<LotLineInput> = {}): LotLineInput => ({
  name,
  quantity,
  estimatedUnitValue: null,
  ...(pricePaid === undefined ? {} : { pricePaid }),
  ...extra,
});

/** A receipt: the lines' prices, what was paid for them, and tax. */
const receipt = (lines: LotLineInput[], extra: Partial<LotInput> = {}): LotInput => ({
  name: 'Thrift store receipt',
  purchasePrice: 40,
  extraCosts: [{ label: 'Sales tax', amount: 4 }],
  purchaseDate: '2026-10-01',
  source: 'Northside Thrift',
  notes: '',
  method: 'price_paid',
  lines,
  ...extra,
});

const lampAndJacket = (lamp: Partial<LotLineInput> = {}, jacket: Partial<LotLineInput> = {}) => [line('Lamp', 1, 10, lamp), line('Jacket', 1, 30, jacket)];

const sell = (itemId: string, quantity: number): SaleInput => ({
  itemId,
  quantity,
  salePrice: 40,
  priceMode: 'per_unit',
  fees: 0,
  shipping: 0,
  otherExpenses: 0,
  saleDate: '2026-10-20',
});

const editOf = (lot: Lot, patch: Partial<LotEditInput> = {}): LotEditInput => ({
  name: lot.name,
  purchasePrice: lot.purchasePrice,
  extraCosts: lot.extraCosts.map((c) => ({ label: c.label, amount: c.amount })),
  purchaseDate: lot.purchaseDate,
  source: lot.source,
  notes: lot.notes,
  method: lot.method,
  estimates: {},
  ...patch,
});

describe('the price of a receipt line', () => {
  it('is the printed line total, or quantity × unit price when no total is printed', () => {
    expect(pricePaidForLine({ quantity: 3, unitPrice: 12.99, lineTotal: null })).toBe(38.97);
    expect(pricePaidForLine({ quantity: 3, unitPrice: 0.1, lineTotal: null })).toBe(0.3);
    // "3 for $35": the printed total wins over 3 × 12.99.
    expect(pricePaidForLine({ quantity: 3, unitPrice: 12.99, lineTotal: 35 })).toBe(35);
  });

  it('takes off a discount printed for that line, and is never guessed', () => {
    expect(pricePaidForLine({ quantity: 1, unitPrice: null, lineTotal: 35, lineDiscount: 5 })).toBe(30);
    expect(pricePaidForLine({ quantity: 2, unitPrice: 10, lineTotal: null, lineDiscount: 2.5 })).toBe(17.5);
    expect(pricePaidForLine({ quantity: 1, unitPrice: null, lineTotal: null })).toBeNull();
    expect(pricePaidForLine({ quantity: 1, unitPrice: null, lineTotal: 0 })).toBe(0);
  });

  it('refuses a refund line and a discount larger than the price', () => {
    expect(() => pricePaidForLine({ quantity: 1, unitPrice: null, lineTotal: -4 })).toThrow('A refund or credit isn’t something you bought. Leave that line out.');
    expect(() => pricePaidForLine({ quantity: 1, unitPrice: null, lineTotal: 5, lineDiscount: 6 })).toThrow('more than its price');
  });
});

describe('splitting a lot by price paid', () => {
  it('a $10 lamp and a $30 jacket with $4 tax cost $11 and $33', () => {
    const { lot, items } = createLot(emptyData(), receipt(lampAndJacket()), clock());
    expect(lot.method).toBe('price_paid');
    expect(lot.lines.map((l) => [l.pricePaid, l.allocatedCost])).toEqual([
      [10, 11],
      [30, 33],
    ]);
    expect(items.map((i) => i.unitCost)).toEqual([11, 33]);
    // The price paid is its own field: never an estimate of value.
    expect(lot.lines.map((l) => l.estimatedUnitValue)).toEqual([null, null]);
    expect(items.map((i) => i.estimatedValue)).toEqual([null, null]);
    expect(lot.lines.every((l) => !('adjustedFrom' in l))).toBe(true);
    expect(lot.history).toHaveLength(1);
    expect(lot.history[0]).toMatchObject({ kind: 'created', previousMethod: 'price_paid', newMethod: 'price_paid', lines: [] });
  });

  it('shares tax, shipping and a discount on the whole receipt in proportion, to the cent', () => {
    // Lines 19.99 + 5.01 + 75.00 (3 for 75) = 100.00; 10.00 off the receipt; 7.20 tax; 4.99 shipping.
    const input = receipt([line('Lamp', 1, 19.99), line('Mug', 1, 5.01), line('Plates', 3, 75)], {
      purchasePrice: 90,
      extraCosts: [
        { label: 'Sales tax', amount: 7.2 },
        { label: 'Shipping', amount: 4.99 },
      ],
    });
    const a = previewLot(input);
    expect(a).toMatchObject({ total: 102.19, pricedTotal: 100, allocatedTotal: 102.19, linesWithoutPrice: 0, adjustedLines: 0 });
    // 102.19 × 19.99% = 20.4278, × 5.01% = 5.1197, × 75% = 76.6425: the two cents left go to the
    // largest remainders.
    expect(a.lines.map((l) => l.allocatedCost)).toEqual([20.43, 5.12, 76.64]);
    expect(toCents(multiplyMoney(a.lines[2].unitCost, 3))).toBe(7664);
  });

  it('a free line costs nothing; if every line is free there is nothing to split by', () => {
    const a = previewLot(receipt([line('Free tote', 1, 0), ...lampAndJacket()]));
    expect(a.lines.map((l) => l.allocatedCost)).toEqual([0, 11, 33]);
    expect(a.linesWithZeroPrice).toBe(1);
    expect(lotInputErrors(receipt([line('Free tote', 1, 0), line('Free pen', 2, 0)]))).toEqual({
      method: 'Every price paid is 0, so there’s nothing to split by. Enter the prices or split the cost equally.',
    });
  });

  it('never guesses a missing price: it refuses, and the same lines can be split equally', () => {
    const lines = [line('Lamp', 1, 10), line('Box of cables', 1, null), line('Jacket', 1, undefined)];
    expect(lotInputErrors(receipt(lines))).toEqual({
      'line.1.price': 'Enter what you paid for this line, or split the cost equally.',
      'line.2.price': 'Enter what you paid for this line, or split the cost equally.',
      method: '2 lines have no price paid. Enter what you paid, or split the cost equally.',
    });
    expect(previewLot(receipt(lines, { method: 'equal' })).lines.map((l) => l.allocatedCost)).toEqual([14.67, 14.67, 14.66]);
  });

  it('leaves refund lines out: a negative price is refused', () => {
    expect(lotInputErrors(receipt([line('Lamp', 1, 10), line('Return: mug', 1, -4)]))['line.1.price']).toBe(
      'A refund or credit isn’t something you bought. Leave that line out.',
    );
  });

  it('always adds up to the amount paid, to the cent, and gives the same result every time', () => {
    let seed = 20261227;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let r = 0; r < 300; r++) {
      const lines = Array.from({ length: 1 + next(12) }, (_, i) => line(`Line ${i + 1}`, 1 + next(5), next(4) === 0 ? 0 : next(50_000) / 100));
      if (lines.every((l) => !l.pricePaid)) lines[0].pricePaid = 1;
      const input = receipt(lines, {
        purchasePrice: next(200_000) / 100,
        extraCosts: [
          { label: 'Tax', amount: next(5_000) / 100 },
          { label: 'Shipping', amount: next(3_000) / 100 },
        ],
      });
      const a = previewLot(input);
      const total = toCents(a.total);
      expect(a.lines.reduce((c, l) => c + toCents(l.allocatedCost), 0)).toBe(total);
      const priced = lines.reduce((c, l) => c + toCents(l.pricePaid!), 0);
      a.lines.forEach((l, i) => {
        expect(Math.abs(toCents(l.allocatedCost) - (total * toCents(lines[i].pricePaid!)) / priced)).toBeLessThan(1);
        expect(toCents(multiplyMoney(l.unitCost, l.quantity))).toBe(toCents(l.allocatedCost));
      });
      expect(previewLot(input)).toEqual(a);
    }
  });
});

describe('costs set by hand before saving', () => {
  it('are kept, marked with what the split gave, and recorded in the history', () => {
    const { lot, items } = createLot(emptyData(), receipt(lampAndJacket({ adjustedCost: 12 }, { adjustedCost: 32 })), clock());
    expect(lot.lines.map((l) => [l.allocatedCost, l.adjustedFrom])).toEqual([
      [12, 11],
      [32, 33],
    ]);
    expect(items.map((i) => i.unitCost)).toEqual([12, 32]);
    expect(lot.history[0].lines.map((l) => [l.itemName, l.previousRemainingCost, l.newRemainingCost])).toEqual([
      ['Lamp', 11, 12],
      ['Jacket', 33, 32],
    ]);
  });

  it('must add up to the amount paid before saving', () => {
    expect(lotInputErrors(receipt(lampAndJacket({ adjustedCost: 12 })))).toEqual({
      allocation: 'The line costs add up to 45.00, but the lot cost 44.00. Take 1.00 off, so they match.',
    });
    expect(lotInputErrors(receipt(lampAndJacket({ adjustedCost: 10 })))).toEqual({
      allocation: 'The line costs add up to 43.00, but the lot cost 44.00. Add 1.00, so they match.',
    });
    expect(() => createLot(emptyData(), receipt(lampAndJacket({ adjustedCost: 12 })), clock())).toThrow('Take 1.00 off');
    expect(lotInputErrors(receipt(lampAndJacket({ adjustedCost: -1 }, { adjustedCost: 45 })))['line.0.cost']).toBe("Cost can't be negative.");
  });

  it('a cost set to what the split already gave is not marked as changed', () => {
    const { lot } = createLot(emptyData(), receipt(lampAndJacket({ adjustedCost: 11 })), clock());
    expect(lot.lines.every((l) => !('adjustedFrom' in l))).toBe(true);
    expect(lot.history[0].lines).toEqual([]);
  });

  it('work with an equal split too', () => {
    const { lot } = createLot(emptyData(), receipt(lampAndJacket({ adjustedCost: 20 }, { adjustedCost: 24 }), { method: 'equal' }), clock());
    expect(lot.lines.map((l) => [l.allocatedCost, l.adjustedFrom])).toEqual([
      [20, 22],
      [24, 22],
    ]);
  });
});

describe('editing a lot split by price paid', () => {
  /** Lamp $10 and 3 jackets for $30, $4 tax: $11 and $33 ($11 a jacket). One jacket sold. */
  function boughtAndOneSold(adjust: Partial<LotLineInput> = {}): { data: AppData; lot: Lot; lampId: string; jacketId: string } {
    const made = createLot(emptyData(), receipt([line('Lamp', 1, 10, adjust), line('Jacket', 3, 30, typeof adjust.adjustedCost === 'number' ? { adjustedCost: 44 - adjust.adjustedCost } : {})]), clock());
    const sold = recordSale(made.data, sell(made.items[1].id, 1), clock());
    return { data: sold.data, lot: made.lot, lampId: made.lot.lines[0].id, jacketId: made.lot.lines[1].id };
  }

  it('shares a new total across the units on hand by what they cost, leaving the sale alone', () => {
    const { data, lot } = boughtAndOneSold();
    const plan = planLotEdit(data, lot.id, editOf(lot, { purchasePrice: 44 }), clock());
    expect(plan.mode).toBe('delta');
    expect(plan.lockedCost).toBe(11);
    // $4 more, split 1 : 2 (the lamp's $10 against two $10 jackets on hand).
    expect(plan.lines.map((l) => [l.itemName, l.previousRemainingCost, l.newRemainingCost])).toEqual([
      ['Lamp', 11, 12.33],
      ['Jacket', 22, 24.67],
    ]);
  });

  it('re-splits the cost in stock when a price is corrected, and records the change', () => {
    const { data, lot, lampId } = boughtAndOneSold();
    const r = applyLotEdit(data, lot.id, editOf(lot, { prices: { [lampId]: 20 } }), 'Misread the lamp price', clock());
    expect(r.plan.mode).toBe('redistribute');
    expect(r.plan.changedFields).toEqual(['prices']);
    // The lamp's $20 against two jackets at $10 each: the $33 in stock is shared equally.
    expect(r.plan.lines.map((l) => l.newRemainingCost)).toEqual([16.5, 16.5]);
    expect(r.lot.lines[0].pricePaid).toBe(20);
    const entry = r.lot.history.at(-1)!;
    expect(entry).toMatchObject({ kind: 'costs', changedFields: ['prices'], note: 'Misread the lamp price' });
    expect(entry.lines[0]).toMatchObject({ itemName: 'Lamp', previousPricePaid: 10, newPricePaid: 20 });
  });

  it('a new resale estimate doesn’t move a split by price paid', () => {
    const { data, lot, lampId } = boughtAndOneSold();
    const plan = planLotEdit(data, lot.id, editOf(lot, { estimates: { [lampId]: 50 } }), clock());
    expect(plan).toMatchObject({ mode: 'none', costChange: false, changedFields: ['estimates'] });
  });

  it('refuses a missing or negative price, saying which line', () => {
    const { data, lot, lampId } = boughtAndOneSold();
    expect(lotEditErrors(data, lot.id, editOf(lot, { prices: { [lampId]: null } }))).toEqual({
      'line.0.price': 'Enter what you paid for this line, or split the cost equally.',
      method: 'A line has no price paid. Enter what you paid, or split the cost equally.',
    });
    expect(lotEditErrors(data, lot.id, editOf(lot, { prices: { [lampId]: -3 } }))['line.0.price']).toContain('refund');
    // Switching to an equal split needs no prices.
    expect(lotEditErrors(data, lot.id, editOf(lot, { method: 'equal', prices: { [lampId]: null } }))).toEqual({});
  });

  it('a cost set by hand stays marked until a re-split replaces it', () => {
    const { data, lot, lampId } = boughtAndOneSold({ adjustedCost: 14 });
    expect(lot.lines.map((l) => l.adjustedFrom)).toEqual([11, 33]);
    const renamed = applyLotEdit(data, lot.id, editOf(lot, { name: 'Thrift run' }), '', clock());
    expect(renamed.lot.lines.map((l) => l.adjustedFrom)).toEqual([11, 33]);
    const delta = applyLotEdit(renamed.data, lot.id, editOf(renamed.lot, { purchasePrice: 41 }), '', clock());
    expect(delta.lot.lines.map((l) => l.adjustedFrom)).toEqual([11, 33]);
    const resplit = applyLotEdit(delta.data, lot.id, editOf(delta.lot, { prices: { [lampId]: 12 } }), '', clock());
    expect(resplit.lot.lines.map((l) => l.adjustedFrom)).toEqual([undefined, undefined]);
    // The history still says they were set by hand when the lot was saved.
    expect(resplit.lot.history[0].lines.map((l) => l.newRemainingCost)).toEqual([14, 30]);
  });
});
