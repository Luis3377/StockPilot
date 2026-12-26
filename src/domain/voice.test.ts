import { describe, expect, it } from 'vitest';
import { parseVoice } from './voice';

const parse = (text: string) => parseVoice(text, 'USD', '2027-01-01');
describe('voice entry drafts', () => {
  it('uses the local calendar and separates quantity, unit cost, condition and source', () => {
    expect(parse('I bought five used Xbox controllers for $100 total at a garage sale yesterday.')).toEqual({
      kind: 'purchase', total: 100,
      item: { name: 'Xbox controllers', quantity: 5, unitCost: 20, condition: 'used', source: 'garage sale', purchaseDate: '2026-12-31' },
    });
  });
  it('distinguishes each from total and supports number words and grouped amounts', () => {
    expect(parse('Bought twenty-one records for five dollars each')).toMatchObject({ total: 105, item: { quantity: 21, unitCost: 5 } });
    expect(parse('I purchased 3 lamps for 10 total')).toMatchObject({ total: 10, item: { unitCost: 3.3333 } });
    expect(parse('Add a bike for $1,250.50')).toMatchObject({ total: 1250.5, item: { quantity: 1 } });
    expect(parse('Bought a controller for one hundred twenty dollars')).toMatchObject({ total: 120 });
  });
  it('accepts spoken cents and leaves New Balance intact', () => {
    expect(parse('I bought a New Balance shoe for twelve dollars and fifty cents')).toMatchObject({
      total: 12.50, item: { name: 'New Balance shoe' },
    });
  });
  it('can clarify the price without repeating the full command', () => {
    const words = 'I sold two lamps for 30 with 4 fees';
    expect(parse(words)).toMatchObject({ kind: 'help', clarifyPrice: true });
    expect(parseVoice(words, 'USD', undefined, 'total')).toMatchObject({ total: 30, fees: 4 });
    expect(parseVoice(words, 'USD', undefined, 'each')).toMatchObject({ total: 60, fees: 4 });
  });
  it('keeps fees, shipping and other expenses separate from sale proceeds', () => {
    expect(parse('I sold two lamps on eBay for $35 each with $5 shipping and $4 in fees plus 2 other expenses today.')).toEqual({
      kind: 'sale', name: 'lamps', platform: 'eBay', quantity: 2, total: 70, fees: 4, shipping: 5, otherExpenses: 2, saleDate: '2027-01-01',
    });
    expect(parse('Sold a bike for 90 on Facebook Marketplace')).toMatchObject({ name: 'bike', total: 90, platform: 'Facebook Marketplace' });
  });
  it('keeps searches and questions read only', () => {
    expect(parse('Find red shoes')).toEqual({kind: 'find', text: 'red shoes'});
    expect(parse('How much money have I made this month?')).toMatchObject({kind: 'question'});
  });
  it.each(['bought two things for 40', 'bought a lamp for $12,50', 'bought a lamp for 1e3', 'bought a lamp for -25',
    'sold 1.5 lamps for 4 each', 'sold 1e3 lamps for 45 total', 'sold five thousand items for 35 each', 'sold zero lamps for 10',
    'bought 750 lamps for 1 total', 'sold two lamps and one chair for 30 total', 'sold a lamp for 30 with 5 fees and 6 fees',
    'sold a lamp for one twenty', 'add a lamp for 1.555', 'sold a lamp for 20 tomorrow', 'delete all items',
    'sold a lamp for 42 plus shipping', 'bought three lamps for 20 total each', 'sold a lamp for 12 with 5% fees',
  ])('asks for clarification instead of guessing for %s', text => {
    expect(parse(text).kind).toBe('help');
  });
  it('never converts dollar amounts to another configured currency', () => {
    expect(parseVoice('I bought a lamp for $5', 'EUR').kind).toBe('help');
    expect(parseVoice('I bought a lamp for 5', 'EUR')).toMatchObject({ total: 5 });
  });
});

describe('quick entry quantities and pricing', () => {
  it('handles at with a rate, platform and date, preserving each or total clarification', () => {
    expect(parse('I sold 3 shirts at 10 each')).toMatchObject({ kind: 'sale', quantity: 3, total: 30 });
    expect(parse('sold 3 shirts on eBay at ten dollars each yesterday')).toMatchObject({ platform: 'eBay', total: 30, saleDate: '2026-12-31' });
    expect(parse('sold 3 shirts at 10')).toMatchObject({ clarifyPrice: true });
    expect(parse('bought three lamps for 30 total at a garage sale')).toMatchObject({ item: { source: 'garage sale' } });
  });
  it('counts a dozen without accepting malformed multiples', () => {
    expect(parse('I bought a dozen shirts for 60 total')).toMatchObject({ item: { name: 'shirts', quantity: 12 } });
    expect(parse('I bought two dozen shirts for 60 total').kind).toBe('help');
  });
});

describe('voice amount hints', () => {
  it.each(['10 euros', '12 pounds', '£8', '€25'])('explains the currency restriction for %s', price => {
    expect(parse('Bought one lamp for ' + price)).toMatchObject({ kind: 'help', message: expect.stringMatching(/without a currency/i) });
  });
  it('explains why 100 cents is refused', () => {
    expect(parse('Bought one lamp for 5 dollars and 100 cents')).toMatchObject({ kind: 'help', message: expect.stringContaining('0 to 99 cents') });
  });
});
