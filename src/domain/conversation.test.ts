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
    expect(chat('I just got two lamps', 'ten each', 'actually make that four', 'quantity', 'they are used', 'from Goodwill', 'yesterday').draft)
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
  it('routes new financial and inventory questions after finding an item', () => {
    for (const q of ['How much profit did I make this month?', 'How much profit have I made?', 'How many items do I have?']) {
      expect(chat('Find Xbox', q)).toEqual(chat(q));
    }
    expect(chat('Find Xbox', 'How many do I have?').reply).toContain('5 on hand');
    expect(chat('Find Xbox', 'How much did it cost?').reply).toContain('$20.00');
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

describe('clarifying corrections before review', () => {
  it.each(['make it 25', 'make that 25', 'actually make that twenty five', 'change it to 25', 'I bought 25'])('asks about %s, retaining the old purchase until clarified', text => {
    const original = chat('I bought one lamp for 20');
    const asked = respond(original, text, ctx);
    expect(asked.draft).toEqual(original.draft);
    expect(asked.reply).toMatch(/25 items.*\$25/);
    expect(reviewable(asked, ctx)).toBe(false);
    expect(reviewable(respond(asked, 'save it', ctx), ctx)).toBe(false);
    expect(reviewable(respond(asked, '25 bananas', ctx), ctx)).toBe(false);
    expect(respond(asked, 'price', ctx).draft).toMatchObject({ total: 25, item: { quantity: 1 } });
    expect(respond(asked, 'quantity', ctx).draft).toMatchObject({ total: 20, item: { quantity: 25 } });
  });
  it('does not record 40 units even with sufficient stock', () => {
    const stock = { ...ctx, data: withItem({ name: 'lamp', quantity: 60 }).data };
    const original = respond(welcome, 'I sold a lamp for 30', stock);
    const ask = respond(original, 'make it 40', stock);
    expect(ask.draft).toEqual(original.draft);
    expect(reviewable(ask, stock)).toBe(false);
    const fixed = respond(ask, '40 dollars', stock);
    expect(fixed.draft).toMatchObject({ quantity: 1, total: 40 });
    expect(reviewable(fixed, stock)).toBe(true);
  });
  it('separates the count choice from each versus total for multiple items', () => {
    const s = chat('I bought five controllers for 100 total', 'make it 90');
    expect(s.draft).toMatchObject({ total: 100, item: { quantity: 5 } });
    expect(reviewable(s, ctx)).toBe(false);
    const price = respond(s, 'price', ctx);
    expect(price.choices).toEqual(['Total', 'Each']);
    expect(reviewable(price, ctx)).toBe(false);
    expect(respond(price, 'total', ctx).draft).toMatchObject({ total: 90, item: { quantity: 5, unitCost: 18 } });
    expect(respond(s, 'each', ctx).draft).toMatchObject({ total: 450, item: { quantity: 5 } });
    expect(respond(s, 'keep original', ctx).draft).toEqual(s.draft);
    expect(reviewable(respond(s, 'keep original', ctx), ctx)).toBe(true);
  });
  it('handles clear units, currency and explicit quantity directly', () => {
    expect(chat('I bought 3 lamps for 45 total', 'I bought 50', '50 items').draft).toMatchObject({ item: { quantity: 50 } });
    expect(chat('I bought a lamp for 20', 'make it 25 dollars').draft).toMatchObject({ total: 25, item: { quantity: 1 } });
    expect(chat('I bought a lamp for 20', 'make it $25').draft).toMatchObject({ total: 25, item: { quantity: 1 } });
    expect(chat('I bought 2 lamps for 10 each', 'there were 3', 'make that 4 items').draft).toMatchObject({ total: 40, item: { quantity: 4 } });
  });
  it('clarifies a count before price without losing item, date or source', () => {
    const s = chat('I bought two lamps at a garage sale yesterday', 'make it three');
    expect(s.reply).toMatch(/3 items.*\$3/);
    const pair = respond(s, '45 total', ctx);
    expect(pair.draft).toBeUndefined();
    expect(pair.reply).toContain('3 items for $45.00 total');
    expect(respond(pair, 'yes', ctx).draft).toMatchObject({ total: 45, item: { quantity: 3, unitCost: 15 } });
    const adjusted = respond(s, 'quantity', ctx);
    expect(adjusted.reply).toMatch(/how much/i);
    expect(respond(adjusted, '45 total', ctx).draft).toMatchObject({ total: 45, item: { quantity: 3, name: 'lamps', unitCost: 15, source: 'garage sale', purchaseDate: '2026-12-25' } });
    expect(respond(s, '3 each', ctx).draft).toMatchObject({ total: 6, item: { quantity: 2 } });
    expect(chat('I sold one Xbox controller on eBay', 'change quantity to two', '30 each').draft)
      .toMatchObject({ total: 60, quantity: 2, platform: 'eBay' });
  });
  it('recognizes at as a price, including the each basis for later corrections', () => {
    expect(chat('I sold 3 shirts at 10 each', 'change quantity to four').draft)
      .toMatchObject({ kind: 'sale', name: 'shirts', quantity: 4, total: 40 });
    expect(chat('sold 3 shirts at 10', 'each').draft).toMatchObject({ total: 30 });
  });
  it.each(['my', 'the', 'our'])('matches %s Nintendo 64 without treating the model number as a count', word => {
    const game = withItem({ name: 'Nintendo 64' });
    const state = { ...ctx, data: game.data };
    const sale = respond(respond(welcome, 'I sold ' + word + ' Nintendo 64', state), '50', state);
    expect(sale.itemId).toBe(game.item.id);
    expect(sale.draft).toMatchObject({ quantity: 1, total: 50 });
  });
  it('allows a dozen as an explicit count', () => {
    expect(chat('I bought a dozen shirts', '60 total').draft).toMatchObject({ total: 60, item: { quantity: 12, name: 'shirts', unitCost: 5 } });
    expect(chat('I bought 2 shirts for 5 each', 'make it a dozen').draft).toMatchObject({ total: 60, item: { quantity: 12 } });
  });
  it.each(['fees were 10 percent', 'fees were 10%', 'fees were ten percent'])('confirms the fee base and amount for %s', words => {
    const ask = chat('sold two Xbox controllers for 30 each', words);
    expect(ask.reply).toMatch(/10%.*\$60.00.*\$6.00/);
    expect(reviewable(ask, ctx)).toBe(false);
    expect(respond(ask, 'no', ctx).draft).not.toHaveProperty('fees');
    const applied = respond(ask, 'yes', ctx);
    expect(applied.draft).toMatchObject({ fees: 6 });
    expect(reviewable(applied, ctx)).toBe(true);
    const changed = respond(applied, 'make it 75 total', ctx);
    expect(reviewable(changed, ctx)).toBe(false);
    expect(respond(changed, 'cancel change', ctx).draft).toEqual(applied.draft);
    expect(respond(changed, 'yes', ctx).draft).toMatchObject({ total: 75, fees: 7.5 });
    expect(respond(respond(applied, 'fees were 4', ctx), 'make it 75 total', ctx).draft).toMatchObject({ fees: 4 });
  });
  it.each(['fees were 101%', 'fees were -5 percent', 'fees were 5,5 percent', 'fees were 20 dollars percent'])('rejects malformed rates in %s', text => {
    const s = chat('sold one Xbox controller for 40 with 3 fees', text);
    expect(s.draft).toMatchObject({ fees: 3 });
    expect(s.choices).toBeUndefined();
  });
});

describe('SP-050 contextual replies', () => {
  it('asks for the missing count before pricing plural items and keeps source and date', () => {
    const start = chat('I bought lamps at a garage sale yesterday');
    expect(start.reply).toMatch(/how many/i);
    expect(respond(start, '45 total', ctx).draft).toBeUndefined();
    expect(respond(start, 'two', ctx).reply).toMatch(/how much/i);
    expect(chat('I bought lamps at a garage sale yesterday', 'make it three', '45 total').draft)
      .toMatchObject({ item: { name: 'lamps', quantity: 3, source: 'garage sale', unitCost: 15, purchaseDate: '2026-12-25' } });
  });
  it('keeps an existing price and still clarifies the basis after the count', () => {
    expect(chat('I bought lamps for 50 total').draft).toBeUndefined();
    expect(chat('I bought lamps for 50 total', '2 items').draft).toMatchObject({ total: 50, item: { quantity: 2 } });
    expect(chat('I sold Xbox controllers at 30', '2').choices).toEqual(['Total', 'Each']);
    expect(chat('I sold Xbox controllers at 30', '2', 'each').draft).toMatchObject({ quantity: 2, total: 60 });
    expect(chat('I bought a pair of shoes for 50').draft).toMatchObject({ item: { quantity: 1 } });
  });
  it('accepts make it as a number only when the app asked how many', () => {
    const limited = { ...ctx, data: withItem({ name: 'lamp', quantity: 2 }).data };
    const s = respond(welcome, 'I sold 3 lamps for 30 each', limited);
    expect(s.reply).toMatch(/How many/);
    const changed = respond(s, 'make it 2', limited);
    expect(changed.draft).toMatchObject({ quantity: 2, total: 60 });
    expect(reviewable(changed, limited)).toBe(true);
    expect(reviewable(respond(changed, 'make it 3', limited), limited)).toBe(false);
    expect(respond(changed, 'make it 3', limited).reply).toContain('3 items or');
  });
  it.each(['12 pounds total', '12 euros each', 'actually £12 total'])('explains currency corrections for %s', text => {
    const s = chat('Bought three lamps for 45 total');
    const next = respond(s, text, ctx);
    expect(next.draft).toEqual(s.draft);
    expect(next.reply).toMatch(/currency.*USD/i);
  });
  it('explains refused future dates and retains the draft', () => {
    const s = chat('Bought a lamp for 20');
    const next = respond(s, 'change the date to tomorrow', ctx);
    expect(next.reply).toMatch(/future|today or yesterday/i);
    expect(next.draft).toEqual(s.draft);
  });
});

describe('SP-050 over-stock quantity retries', () => {
  const stock = { ...ctx, data: withItem({ name: 'lamp', quantity: 6 }).data };

  it('SP-059 accepts a fresh count after another sale while the draft was open', () => {
    const original = respond(welcome, 'I sold two lamps for 60 total', stock);
    expect(reviewable(original, stock)).toBe(true);
    const changed = { ...stock, data: { ...stock.data, items: stock.data.items.map(i => ({ ...i, quantity: 1 })) } };
    expect(reviewable(original, changed)).toBe(false);
    const corrected = respond(original, '1', changed);
    expect(corrected.draft).toMatchObject({ quantity: 1, total: 60 });
    expect(reviewable(corrected, changed)).toBe(true);
    expect(respond(original, '1 total', changed).choices).toContain('Price');
    expect(reviewable(respond(original, '2', changed), changed)).toBe(false);
  });

  it('accepts a valid count after a dollar amount without changing the sale total', () => {
    const original = respond(welcome, 'I sold ten lamps for 100 total', stock);
    expect(original.reply).toContain('Only 6 available');
    const rejected = respond(original, '$2', stock);
    expect(rejected.reply).toContain('positive whole quantity');
    expect(rejected.draft).toEqual(original.draft);
    expect(reviewable(rejected, stock)).toBe(false);

    const corrected = respond(rejected, '2', stock);
    expect(corrected.draft).toMatchObject({ kind: 'sale', quantity: 2, total: 100 });
    expect(reviewable(corrected, stock)).toBe(true);
    expect(respond(corrected, 'make it 3', stock).choices).toContain('Price');
  });

  it('keeps asking after multiple bad answers and another excessive count, preserving each pricing', () => {
    let s = respond(welcome, 'I sold ten lamps for 10 each with 4 fees', stock);
    for (const answer of ['0', '1.5', 'seven', '$2', 'sorry']) {
      s = respond(s, answer, stock);
      expect(reviewable(s, stock)).toBe(false);
    }
    const corrected = respond(s, 'make it two', stock);
    expect(corrected.draft).toMatchObject({ quantity: 2, total: 20, fees: 4 });
    expect(reviewable(corrected, stock)).toBe(true);
  });

  it('does not let a number bypass an intervening fee confirmation', () => {
    const original = respond(welcome, 'I sold ten lamps for 100 total', stock);
    const fee = respond(original, 'fees were 10 percent', stock);
    const stillAsking = respond(fee, '2', stock);
    expect(stillAsking.draft).toEqual(original.draft);
    expect(stillAsking.clarification?.kind).toBe('fee');
    const corrected = respond(respond(stillAsking, 'yes', stock), '2', stock);
    expect(corrected.draft).toMatchObject({ quantity: 2, total: 100, fees: 10 });
  });
});

describe('SP-052 price-shaped answers to a stock count question', () => {
  const stock = { ...ctx, data: withItem({ name: 'lamp', quantity: 6 }).data };
  const original = respond(welcome, 'I sold ten lamps for 100 total', stock);

  it.each(['two total', '2 total', 'two each', 'make it 2 each', 'actually two in total', '2 per item'])('clarifies %s without editing either value', answer => {
    const ask = respond(original, answer, stock);
    expect(ask.reply).toContain('2 items or $2.00');
    expect(ask.draft).toEqual(original.draft);
    expect(reviewable(ask, stock)).toBe(false);
    const quantity = respond(ask, 'Quantity', stock);
    expect(quantity.draft).toMatchObject({ quantity: 2, total: 100 });
    expect(reviewable(quantity, stock)).toBe(true);
    expect(respond(ask, 'Keep original', stock).draft).toEqual(original.draft);
  });

  it.each([['two total', 2], ['2 each', 20]] as const)('keeps the basis on an explicit price choice after %s', (words, total) => {
    const chosen = respond(respond(original, words, stock), 'Price', stock);
    expect(chosen.draft).toMatchObject({ quantity: 10, total });
    expect(chosen.reply).toContain('$' + total + '.00');
    expect(chosen.reply).toContain('How many');
    expect(respond(chosen, '2', stock).draft).toMatchObject({ quantity: 2, total: total === 2 ? 2 : 4 });
  });

  it('reads an explicit change back even when the quantity is still too high', () => {
    const s = respond(original, 'two dollars each', stock);
    expect(s.draft).toMatchObject({ total: 20, quantity: 10 });
    expect(s.reply).toMatch(/\$20.00.*Only 6 available/);
    expect(respond(original, 'the total was 2 total', stock).draft?.total).toBe(2);
  });
});
