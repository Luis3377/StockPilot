// SP-019 / SP-020 in a real browser: the dates the app saves and shows are the local calendar date,
// late on New Year's Eve in the Americas and early on New Year's Day in Asia. The rest of the suite
// runs in the browser's default zone (UTC in CI), where the local and UTC dates agree.

import { expect, test } from '@playwright/test';
import { nav, onboard } from './helpers';
import { FEB, fixture, importReport } from './payoutHelpers';

const CASES = [
  { zone: 'America/Chicago', instant: '2027-01-01T03:00:00Z', wall: '9 PM on Dec 31', date: 'Dec 31, 2026', iso: '2026-12-31' },
  { zone: 'America/Los_Angeles', instant: '2027-01-01T01:00:00Z', wall: '5 PM on Dec 31', date: 'Dec 31, 2026', iso: '2026-12-31' },
  { zone: 'Asia/Tokyo', instant: '2026-12-31T23:30:00Z', wall: '8:30 AM on Jan 1', date: 'Jan 1, 2027', iso: '2027-01-01' },
] as const;

for (const c of CASES) {
  test.describe(`${c.zone}, ${c.wall}`, () => {
    test.use({ timezoneId: c.zone, locale: 'en-US' });

    test('the sourcing timer saves the local date and counts in that month (SP-019)', async ({ page }) => {
      await page.clock.install({ time: new Date(c.instant) });
      await onboard(page, 'Reseller');
      await expect.poll(() => page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(c.zone);
      await nav(page, 'Smart Insights');
      await page.getByTestId('sourcing-link').click();
      await page.getByTestId('sourcing-tabs').getByRole('tab', { name: 'Time log' }).click();
      await page.getByTestId('timer-activity').selectOption('sourcing');
      await page.getByTestId('timer-start').click();
      await page.clock.fastForward('20:00');
      await page.getByTestId('timer-stop').click();
      const entry = page.getByTestId('time-entry').first();
      await expect(entry).toContainText('20 min');
      await expect(entry).toContainText(c.date);
      // Saved with the local date, so "This month" includes it.
      const saved = await page.evaluate(
        () =>
          new Promise<string[]>((resolve, reject) => {
            const open = indexedDB.open('stockpilot');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const names = [...db.objectStoreNames];
              const tx = db.transaction(names, 'readonly');
              const dates: string[] = [];
              for (const n of names) {
                const all = tx.objectStore(n).getAll();
                all.onsuccess = () => {
                  const walk = (v: unknown) => {
                    if (v && typeof v === 'object') {
                      const o = v as Record<string, unknown>;
                      if (Array.isArray(o.timeEntries)) for (const e of o.timeEntries as { date: string }[]) dates.push(e.date);
                      for (const x of Object.values(o)) walk(x);
                    }
                  };
                  walk(all.result);
                };
              }
              tx.oncomplete = () => resolve(dates);
            };
          }),
      );
      expect([...new Set(saved)]).toEqual([c.iso]);
    });

    test('“already imported on” shows the local date (SP-020)', async ({ page }) => {
      await page.clock.install({ time: new Date(c.instant) });
      await onboard(page, 'Reseller');
      await importReport(page, FEB);
      await page.getByRole('button', { name: 'Import eBay report' }).first().click();
      const d = page.getByTestId('payout-import');
      await d.getByTestId('payout-file').setInputFiles(fixture(FEB));
      await expect(d.getByTestId('payout-import-duplicate')).toContainText(`This file was already imported on ${c.date}`);
    });
  });
}

// SP-021: a sale or purchase dated after today is refused with a message, instead of being saved
// and silently left out of "This month" and "This year".
test.describe('future dates', () => {
  test.use({ timezoneId: 'America/Chicago', locale: 'en-US' });

  test('a future sale date and a future purchase date are refused with today’s date', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-26T03:30:00Z') }); // 9:30 PM Dec 25 in Chicago
    await onboard(page, 'Reseller');
    await nav(page, 'Inventory');
    await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
    const item = page.getByTestId('item-form');
    await item.getByLabel('Item name').fill('Brass lamp');
    await item.getByLabel('Cost per item').fill('10');
    const date = item.getByLabel('Purchase date');
    if (!(await date.isVisible())) await item.getByRole('button', { name: /More details/ }).click();
    await item.getByLabel('Purchase date').fill('2026-12-26');
    await item.getByRole('button', { name: 'Add item' }).click();
    await expect(item.getByText('The purchase date can’t be in the future. Today is Dec 25, 2026.')).toBeVisible();
    await item.getByLabel('Purchase date').fill('2026-12-25');
    await item.getByRole('button', { name: 'Add item' }).click();
    await expect(item).toBeHidden();

    await nav(page, 'Sales & Profit');
    await page.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
    const sale = page.getByTestId('sale-form');
    const select = sale.getByLabel('Item sold');
    await select.selectOption((await select.locator('option', { hasText: 'Brass lamp' }).first().getAttribute('value'))!);
    await sale.getByLabel('Sale price').fill('30');
    await sale.getByLabel('Sale date').fill('2027-03-01');
    await sale.getByRole('button', { name: 'Record sale' }).click();
    await expect(sale.getByText('The sale date can’t be in the future. Today is Dec 25, 2026.')).toBeVisible();
    await expect(sale.getByLabel('Sale date')).toHaveAttribute('max', '2026-12-25');
    await sale.getByLabel('Sale date').fill('2026-12-25');
    await sale.getByRole('button', { name: 'Record sale' }).click();
    await expect(sale).toBeHidden();
  });
});
