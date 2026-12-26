import { describe, expect, it } from 'vitest';
import { recordSale } from './actions';
import { chooseItem, respond, reviewable, welcome, type Session } from './conversation';
import { clock, withItem } from './testUtils';
import { defaultSettings } from './types';

const { data, item } = withItem({ name: 'Xbox controllers', sku: 'PAD-1', unitCost: 20, location: 'Bin 3' });
const ctx = { data, settings: { ...defaultSettings(), mode: 'reseller' as const }, today: '2026-12-26' };
const chat = (...lines: string[]) => lines.reduce<Session>((s, text) => respond(s, text, ctx), welcome);

describe('voice conversations', () => {
  it('asks for price and basis, then keeps context while correcting the price', () => {
    const s = chat('Hey StockPilot, I bought five Xbox controllers at a garage sale yesterday.');
    expect(s.reply).toMatch(/how much/i);
    const price = respond(s, 'One hundred dollars.', ctx);
    expect(price.choices).toEqual(['Total', 'Each']);
    const draft = respond(price, 'Total.', ctx);
    expect(draft.draft).toMatchObject({ total: 100, item: { quantity: 5, unitCost: 20, source: 'garage sale', purchaseDate: '2026-12-25' } });
    const changed = respond(draft, 'Actually, it was $90.', ctx);
    expect(reviewable(changed, ctx)).toBe(false);
    const done = respond(changed, 'Total', ctx);
    expect(done.draft).toMatchObject({ total: 90, item: { unitCost: 18, source: 'garage sale' } });
    expect(respond(done, 'How much is that each?', ctx).reply).toContain('$18.00');
  });
  it('preserves per-item prices, dates and condition across edits', () => {
    expect(chat('I just got two lamps', 'ten each', 'actually make that four', 'they are used', 'from Goodwill', 'yesterday').draft)
      .toMatchObject({ total: 40, item: { name: 'lamps', quantity: 4, condition: 'used', unitCost: 10, purchaseDate: '2026-12-25', source: 'Goodwill' } });
  });
  it('preserves totals and allows a new amount when clarifying', () => {
    expect(chat('Bought three lamps for 45 yesterday', '60 total', 'change quantity to four').draft)
      .toMatchObject({ total: 60, item: { quantity: 4, unitCost: 15, purchaseDate: '2026-12-25' } });
  });
  it('can follow a lookup with a sale and a projected profit without touching inventory', () => {
    const before = JSON.stringify(ctx.data);
    const s = chat('Find Xbox', 'Where are they stored?', 'I sold two of them', '50 each', 'Fees were 4', 'I paid $5 for shipping');
    expect(s.itemId).toBe(item.id);
    expect(s.draft).toMatchObject({ total: 100, quantity: 2, shipping: 5, fees: 4 });
    expect(respond(s, 'How much would I make?', ctx).reply).toMatch(/\$51\.00 profit.*3 left/);
    expect(respond(s, 'save it', ctx).reply).toMatch(/nothing has been saved/i);
    expect(JSON.stringify(ctx.data)).toBe(before);
  });
  it('understands a spoken name and a short sale price', () => {
    expect(chat('Hey Stock Pilot, I sold two Xbox controllers', 'I got 50', 'that was the total').draft)
      .toMatchObject({ kind: 'sale', quantity: 2, total: 50 });
  });
  it('can answer a short follow-up to an inventory lookup', () => {
    expect(chat('find Xbox', 'where are they stored?').reply).toContain('Bin 3');
  });
  it('never double counts costs or ignores an extra fee in a price edit', () => {
    const s = chat('Sold an Xbox controller for 40 with 4 fees', 'add 3 fees');
    expect(s.draft).toMatchObject({ fees: 4 });
    expect(respond(s, 'shipping was five', ctx).draft).toMatchObject({ fees: 4, shipping: 5 });
    expect(respond(s, 'fees were 6', ctx).draft).toMatchObject({ fees: 6 });
    expect(respond(s, 'it was 90 with 2 fees', ctx).draft).toEqual(s.draft);
  });
  it('accepts a short count when too many units were sold', () => {
    const s = chat('I sold six Xbox controllers for $35 each');
    expect(reviewable(s, ctx)).toBe(false);
    expect(respond(s, 'two', ctx).draft).toMatchObject({ total: 70, quantity: 2 });
  });
  it('requires a choice between duplicate names', () => {
    const other = { ...ctx, data: withItem({ name: item.name, sku: 'PAD-2' }, data).data };
    const s = respond(welcome, 'I sold one Xbox controller for 35', other);
    expect(reviewable(s, other)).toBe(false);
    expect(respond(s, 'PAD-1', other)).toEqual(chooseItem(s, item.id, other));
    expect(reviewable(chooseItem(s, item.id, other), other)).toBe(true);
  });
  it('keeps a what-if separate from the actual purchase across follow-ups', () => {
    const s = chat('I paid 90 total for five Xbox controllers', 'What if I sell them for 35 each?');
    expect(s.reply).toMatch(/[$]85.00 profit.*before selling expenses/);
    const lower = respond(s, 'How about 25 each with 5 shipping and 4 fees?', ctx);
    expect(lower.reply).toContain('$26.00 profit');
    expect(respond(lower, '15 each', ctx).draft).toMatchObject({ kind: 'purchase', total: 90 });
    expect(respond(lower, 'What about 15 each?', ctx).reply).toContain('$15.00 loss');
    expect(respond(lower, 'I paid 80 total', ctx).draft).toMatchObject({ kind: 'purchase', total: 80 });
  });
  it('asks what needs changing instead of interpreting yes as approval', () => {
    expect(chat('Bought a bike for 30', 'yes').reply).toMatch(/what should I change/i);
  });
  it('respects sales settings and currency', () => {
    const collector = { ...ctx, settings: { ...ctx.settings, mode: 'collector' as const, collectorSalesEnabled: false } };
    expect(respond(welcome, 'sold a lamp', collector).pending).toBeUndefined();
    expect(respond(welcome, 'bought a lamp for $40', { ...ctx, settings: { ...ctx.settings, currency: 'EUR' } }).draft).toBeUndefined();
  });
  it('recomputes the previous question for another period', () => {
    const sales = recordSale(data, { itemId: item.id, salePrice: 27, quantity: 1, priceMode: 'total', saleDate: '2026-11-02' }, clock('2026-11-02T20:00:00Z'));
    const state = { ...ctx, data: sales.data };
    const s = respond(welcome, 'How much profit did I make this month?', state);
    expect(s.reply).not.toContain('$7.00');
    expect(respond(s, 'What about last month?', state).reply).toContain('$7.00');
  });
  it.each(['12,50', 'change quantity to 1.5', 'erase inventory', 'I sold a bike for $100', 'two are broken', 'save'])('protects a pending draft on %s', words => {
    const s = chat('I bought three lamps for 45 total');
    expect(respond(s, words, ctx).draft).toEqual(s.draft);
  });
});
