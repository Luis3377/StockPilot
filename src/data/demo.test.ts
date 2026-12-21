import { describe, expect, it } from 'vitest';
import { buildDemoData, isDemoSeedItem } from './demo';
import { sanitizeAppData } from './sanitize';

describe('demo data', () => {
  it('builds a valid, internally consistent dataset', () => {
    const data = buildDemoData('2026-10-28');
    expect(data.items.length).toBeGreaterThan(20);
    expect(data.sales.length).toBeGreaterThan(20);
    expect(data.items.every((i) => i.quantity >= 0)).toBe(true);
    expect(data.items.every((i) => i.notes.includes('Sample'))).toBe(true);
    expect(data.countHistory).toHaveLength(1);
    expect(data.adjustments.filter((a) => a.source === 'count_check')).toHaveLength(1);
    expect(sanitizeAppData(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(data.sales.every((s) => s.saleDate <= '2026-10-28')).toBe(true);
  });

  it('shows the signature features, every record labelled as sample data (SP-009)', () => {
    const data = buildDemoData('2026-10-28');
    // A bulk lot split three ways, and a Max Bid plan that was bought (Predicted vs. actual).
    expect(data.lots).toHaveLength(2);
    expect(data.bidPlans.map((p) => p.status).sort()).toEqual(['draft', 'purchased']);
    const bought = data.bidPlans.find((p) => p.purchase);
    expect(data.lots.some((l) => l.id === bought?.purchase?.lotId)).toBe(true);
    for (const lot of data.lots) expect(lot.lines.length).toBeGreaterThan(1);
    // Lot items sold too, so lot performance has actual results.
    const lotItemIds = new Set(data.lots.flatMap((l) => l.lines.map((line) => line.itemId)));
    expect(data.sales.filter((s) => lotItemIds.has(s.itemId)).length).toBeGreaterThanOrEqual(4);
    // Profit by source: sources, a trip with an expense, logged time.
    expect(data.sourcing.sources.map((s) => s.name).sort()).toEqual(['Goodwill — Main St', 'Maple Ave estate sale']);
    expect(data.sourcing.sessions).toHaveLength(1);
    expect(data.sourcing.timeEntries).toHaveLength(3);
    // Financial Planning: a 25% tax reserve with a deposit.
    expect(data.planning.categories.find((c) => c.kind === 'tax')?.percent).toBe(25);
    // Nothing the demo made is mistaken for something you added while trying it out.
    expect(data.items.every(isDemoSeedItem)).toBe(true);
    // No month is closed, so every demo record can still be edited.
    expect(data.monthlyClose.closes).toHaveLength(0);
  });
});
