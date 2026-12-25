// Wording and defaults from the post-deploy QA (2026-12-25, "smaller observations"). Each case
// failed before its fix.

import { describe, expect, it } from 'vitest';
import { answerQuestion, suggestedQuestions, SUGGESTED_QUESTIONS, type InsightsContext } from './assistant';
import { buildInsights, slowMovingSection } from './rules';
import { defaultReviewYear } from './yearEnd';
import { buildDemoData } from '../data/demo';
import { addItem, recordSale } from '../domain/actions';
import { defaultSettings, emptyData, type Settings } from '../domain/types';
import { settingsForMode } from '../lib/modes';
import { feedbackHelp } from '../lib/feedback';

const TODAY = '2026-12-25';
const at = (date: string) => ({ now: new Date(`${date}T12:00:00.000Z`) });

describe('Smart Insights suggests questions that fit the mode', () => {
  const BUSINESS_ONLY = ['What is my profit per hour?', 'Which products are running low?', 'How much profit have my bulk lots made?', 'How did my business perform this month?'];

  it('a collector who doesn’t track sales gets questions about the collection, none about sales or profit', () => {
    const qs = suggestedQuestions({ mode: 'collector', collectorSalesEnabled: false });
    expect(qs.length).toBeGreaterThanOrEqual(3);
    for (const q of qs) expect(q).not.toMatch(/profit|sell|sold|sale|payout|platform|discount|expense|business|per hour|running low/i);
    expect(qs).toContain('What’s my inventory worth?');
  });

  it('every collection question gets a real answer from a collection with no sales', async () => {
    let data = addItem(emptyData(), { name: 'Rookie card', quantity: 1, unitCost: 40, estimatedValue: 65, purchaseDate: '2026-03-01' }, at('2026-03-01')).data;
    data = addItem(data, { name: 'Vintage comic', quantity: 2, unitCost: 15, estimatedValue: 20, purchaseDate: '2026-05-01' }, at('2026-05-01')).data;
    const settings: Settings = { ...defaultSettings(), mode: 'collector', collectorSalesEnabled: false };
    const ctx: InsightsContext = { data, settings, today: TODAY };
    for (const q of suggestedQuestions(settings)) {
      const a = await answerQuestion(q, ctx);
      expect(['unknown', 'clarify', 'empty', 'no-data'], q).not.toContain(a.intent);
    }
  });

  it('a collector who sells isn’t offered business-only questions; resellers and businesses keep the full list', () => {
    const qs = suggestedQuestions({ mode: 'collector', collectorSalesEnabled: true });
    for (const q of BUSINESS_ONLY) expect(qs).not.toContain(q);
    expect(qs).toContain('How much profit have I made this month?');
    expect(suggestedQuestions({ mode: 'reseller', collectorSalesEnabled: false })).toEqual(SUGGESTED_QUESTIONS);
    expect(suggestedQuestions({ mode: 'business', collectorSalesEnabled: false })).toEqual(SUGGESTED_QUESTIONS);
  });
});

describe('“Sitting the longest” says what it checked', () => {
  it('items just added and never sold aren’t said to have “moved”', () => {
    const data = addItem(emptyData(), { name: 'Lamp', quantity: 2, unitCost: 10, purchaseDate: '2026-12-20' }, at('2026-12-20')).data;
    const s = slowMovingSection(data, defaultSettings(), TODAY);
    expect(s.findings).toHaveLength(0);
    expect(s.summary).not.toMatch(/moved/);
    expect(s.summary).toBe('No in-stock item has gone 60+ days without a sale.');
  });
});

describe('“Missing information” fits a collector who doesn’t sell', () => {
  const data = addItem(emptyData(), { name: 'Charizard card', quantity: 1, unitCost: 40, purchaseDate: '2026-12-20' }, at('2026-12-20')).data;
  it('asks a non-selling collector for a market value, not an asking price', () => {
    const gaps = buildInsights(data, { ...defaultSettings(), mode: 'collector', collectorSalesEnabled: false }, TODAY).dataGaps;
    expect(gaps.join(' ')).not.toMatch(/asking price|projected profit/);
    expect(gaps).toContain('1 in-stock item has no market value yet. Add one for a fuller picture of what your collection is worth.');
  });
  it('still mentions asking prices to anyone who sells', () => {
    for (const s of [{ mode: 'reseller' as const, collectorSalesEnabled: false }, { mode: 'collector' as const, collectorSalesEnabled: true }]) {
      const gaps = buildInsights(data, { ...defaultSettings(), ...s }, TODAY).dataGaps;
      expect(gaps.join(' ')).toMatch(/no asking price, so it isn't included in projected profit/);
      expect(gaps.join(' ')).not.toMatch(/market value/);
    }
  });
});

describe('Year-End Review opens on a year worth reviewing', () => {
  it('a new customer whose only records are this year’s opens on this year', () => {
    const data = addItem(emptyData(), { name: 'Lamp', quantity: 2, unitCost: 10 }, at(TODAY)).data;
    expect(defaultReviewYear(data, '2026')).toBe('2026');
  });

  it('stock bought last year but no sales last year: still this year (2025 would be empty)', () => {
    const data = addItem(emptyData(), { name: 'Lamp', quantity: 2, unitCost: 10, purchaseDate: '2025-06-01' }, at(TODAY)).data;
    expect(defaultReviewYear(data, '2026')).toBe('2026');
  });

  it('with sales last year and no review yet, it opens on last year, as before', () => {
    let data = addItem(emptyData(), { name: 'Lamp', quantity: 2, unitCost: 10, purchaseDate: '2025-06-01' }, at('2025-06-01')).data;
    data = recordSale(data, { itemId: data.items[0].id, quantity: 1, salePrice: 30, priceMode: 'total', saleDate: '2025-08-01' }, at('2025-08-01')).data;
    expect(defaultReviewYear(data, '2026')).toBe('2025');
  });
});

describe('switching to Small business sets the same low-stock default as onboarding', () => {
  it('sets 5 when there is no default yet, and keeps a default the user chose', () => {
    expect(settingsForMode({ ...defaultSettings(), mode: 'reseller' } as Settings, 'business')).toEqual({ mode: 'business', defaultLowStockThreshold: 5 });
    expect(settingsForMode({ ...defaultSettings(), mode: 'reseller', defaultLowStockThreshold: 2 } as Settings, 'business')).toEqual({ mode: 'business' });
  });

  it('leaving Small business keeps the setting (nothing is removed silently)', () => {
    expect(settingsForMode({ ...defaultSettings(), mode: 'business', defaultLowStockThreshold: 5 } as Settings, 'reseller')).toEqual({ mode: 'reseller' });
  });
});

describe('the demo’s planning history shows amounts with their currency', () => {
  it('writes $150.00, not 150.00', () => {
    const log = buildDemoData(TODAY).planning.audit.map((a) => a.detail).join('\n');
    expect(log).toContain('$150.00');
    expect(log).not.toMatch(/(^|[^$\d.,])150\.00/m);
  });

  it('uses the chosen currency', () => {
    const log = buildDemoData(TODAY, 'EUR').planning.audit.map((a) => a.detail).join('\n');
    expect(log).toContain('€150.00');
  });
});

describe('feedback instructions match what this build offers', () => {
  it('with a form linked, it points to Settings → Feedback & problems', () => {
    expect(feedbackHelp('https://forms.example.com/x')).toMatch(/Settings → Feedback & problems/);
  });

  it('without a form, it doesn’t send testers to a form that isn’t there', () => {
    const text = feedbackHelp(null);
    expect(text).toMatch(/reply to your beta invitation/i);
    expect(text).not.toMatch(/go to Settings/);
  });
});
