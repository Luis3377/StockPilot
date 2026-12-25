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
