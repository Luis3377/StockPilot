// On a computer, the choices of a "Show" or "Type" switch keep their labels on one line when there's
// room (SP-035). Each choice took an equal share of the switch, so "Not counted (35)" and
// "Unreconciled (2)" broke onto two lines on a 1366 px screen. Narrow screens may still wrap a label
// between its words (layout-narrow.spec.ts checks 320 px), and the Count Check search icon stays
// centred in its box when the switch beside it is taller.

import { expect, test, type Page } from '@playwright/test';
import { isMobile, onboard } from './helpers';
import { FEB, importReport, setUpSeller } from './payoutHelpers';

/** Labels of switch choices (Segmented, not the mode cards) whose text runs over more than one line. */
async function wrappedChoices(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-segmented] [role="radio"]')]
      .filter((b) => b.getClientRects().length > 0)
      .filter((b) => {
        const range = document.createRange();
        range.selectNodeContents(b);
        const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        return tops.size > 1;
      })
      .map((b) => b.textContent?.trim()),
  );
}

for (const width of [1366, 1024]) {
  test(`switch labels stay on one line at ${width} px: Count Check, Payouts, Settings and every page (SP-035)`, async ({ page }) => {
    test.skip(isMobile(page), 'Computer widths; narrow screens are checked in layout-narrow.spec.ts.');
    await page.setViewportSize({ width, height: 900 });
    await onboard(page, 'Small business', true);

    await page.goto('./#/count');
    await page.getByRole('button', { name: /^Start counting/ }).click();
    await expect(page.getByRole('radio', { name: /^Not counted \(\d+\)$/ })).toBeVisible();
    expect(await wrappedChoices(page), 'Count Check').toEqual([]);
    // The search icon is centred in the search box, not in the taller row.
    const box = await page.getByLabel('Find an item to count').boundingBox();
    const icon = await page.locator('svg.lucide-search').first().boundingBox();
    expect(Math.abs(icon!.y + icon!.height / 2 - (box!.y + box!.height / 2)), 'search icon centred in its box').toBeLessThanOrEqual(1.5);

    await page.goto('./#/settings');
    await expect(page.locator('[data-segmented]').first()).toBeVisible();
    expect(await wrappedChoices(page), 'Settings').toEqual([]);

    for (const path of ['/', '/inventory', '/sales', '/sales/planning', '/insights', '/insights/sourcing', '/inventory/lots', '/inventory/bids']) {
      await page.goto(`./#${path}`);
      await expect(page.locator('main')).toBeVisible();
      expect(await wrappedChoices(page), path).toEqual([]);
    }

    // The sale form's "Price is" and "Enter fees as" switches.
    await page.goto('./#/sales');
    await page.getByRole('button', { name: 'Record sale' }).first().click();
    const sale = page.getByTestId('sale-form');
    const select = sale.getByLabel('Item sold');
    await select.selectOption({ index: 1 });
    await sale.getByLabel('Quantity sold').fill('2');
    await expect(sale.getByRole('radiogroup').first()).toBeVisible();
    expect(await wrappedChoices(page), 'Record sale').toEqual([]);
  });
}

test('the Payouts filter keeps "Unreconciled (n)" and "Needs review (n)" on one line on a computer (SP-035)', async ({ page }) => {
  test.skip(isMobile(page), 'Computer width.');
  await setUpSeller(page);
  await importReport(page, FEB);
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('radio', { name: /^Unreconciled \(\d+\)$/ })).toBeVisible();
    expect(await wrappedChoices(page), `Payouts at ${width} px`).toEqual([]);
  }
});
