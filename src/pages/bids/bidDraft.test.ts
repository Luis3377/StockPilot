import { describe, expect, it } from 'vitest';
import { createBidPlan, defaultAssumptions } from '../../domain/bids';
import { emptyData } from '../../domain/types';
import { draftFromPlan, hasUnsavedWork, newBidItem, type BidDraft } from './bidDraft';

const fresh = () => draftFromPlan(null);
const edit = (change: (d: BidDraft) => Partial<BidDraft>) => {
  const d = fresh();
  return { ...d, ...change(d) };
};

describe('hasUnsavedWork: when leaving the Max Bid page asks first (SP-041)', () => {
  it('a new calculation, untouched: leaves without asking', () => {
    expect(hasUnsavedWork(fresh(), null)).toBe(false);
  });

  it('a new calculation with a name, a premium, a value or a choice made: asks', () => {
    expect(hasUnsavedWork(edit(() => ({ name: 'Storage unit #12' })), null)).toBe(true);
    expect(hasUnsavedWork(edit(() => ({ buyerPremiumPct: '12.5' })), null)).toBe(true);
    expect(hasUnsavedWork(edit(() => ({ totalResaleValue: '900' })), null)).toBe(true);
    expect(hasUnsavedWork(edit(() => ({ kind: 'pallet' })), null)).toBe(true);
    expect(hasUnsavedWork(edit((d) => ({ scenarios: { ...d.scenarios, expected: { ...d.scenarios.expected, resalePct: '55' } } })), null)).toBe(true);
    expect(hasUnsavedWork(edit(() => ({ items: [{ ...newBidItem(), name: 'Bluetooth speaker' }] })), null)).toBe(true);
    expect(hasUnsavedWork(edit(() => ({ fixedCosts: [{ id: 'c1', label: 'Truck rental', amount: '' }] })), null)).toBe(true);
  });

  it('a new calculation typed in and cleared again, fields that start at 0 included: leaves without asking', () => {
    // The premium and sales tax start at "0" and the target at "100": emptying them isn't work to lose.
    expect(hasUnsavedWork(edit(() => ({ name: '   ', buyerPremiumPct: '', salesTaxPct: '', targetRoiPct: '', shippingValue: '' })), null)).toBe(false);
    expect(hasUnsavedWork(edit((d) => ({ scenarios: { ...d.scenarios, expected: { resalePct: '', unsoldPct: '', sellingFeePct: '' } } })), null)).toBe(false);
    // Rows added but never filled in (an item's quantity starts at 1).
    expect(hasUnsavedWork(edit(() => ({ valueMode: 'total', items: [newBidItem(), newBidItem()], fixedCosts: [{ id: 'c1', label: '', amount: ' ' }] })), null)).toBe(false);
  });

  it('a saved plan: any change since it was saved, emptying a field included', () => {
    const { plan } = createBidPlan(emptyData(), { name: 'Pallet', description: '', kind: 'pallet', assumptions: { ...defaultAssumptions(), totalResaleValue: 1000, budget: 400 } });
    const saved = draftFromPlan(plan);
    expect(hasUnsavedWork(saved, plan)).toBe(false);
    expect(hasUnsavedWork({ ...saved, budget: '' }, plan)).toBe(true);
    expect(hasUnsavedWork({ ...saved, name: 'Pallet B' }, plan)).toBe(true);
    expect(hasUnsavedWork({ ...saved, name: 'Pallet B' }, plan) && hasUnsavedWork({ ...saved }, plan)).toBe(false);
  });
});
