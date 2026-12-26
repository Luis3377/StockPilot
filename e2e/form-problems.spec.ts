// A refused form always shows why (SP-034): after a save that can't go ahead, the first problem is
// brought into view and its field has focus. Before the fix the message was set but could sit
// scrolled out of sight (on a phone above, on a short computer window under the footer), and focus
// stayed on the button, so the button looked broken.

import { expect, test, type Locator, type Page } from '@playwright/test';
import { addItem, isMobile, nav, onboard, openItem } from './helpers';

/** Phones use the iPhone 13 project (390 × 664); computers a short window, as in the report. */
async function sizeWindow(page: Page) {
  if (!isMobile(page)) await page.setViewportSize({ width: 1366, height: 700 });
}

const scrollBody = (dialog: Locator, to: 'top' | 'bottom') =>
  dialog.locator('[data-dialog-body]').evaluate((b, where) => (b.scrollTop = where === 'top' ? 0 : b.scrollHeight), to);

/** Focus is on the field, it is marked invalid, and the field and its message are in the visible part of the form. */
async function expectProblemShown(dialog: Locator, label: string) {
  // Not exact: a required field's label ends with an asterisk.
  const field = dialog.getByLabel(label).first();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  const errId = (await field.getAttribute('aria-describedby'))?.split(' ').find((id) => id.endsWith('-err'));
  expect(errId, `${label} should point to its message`).toBeTruthy();
  const message = dialog.locator(`[id="${errId}"]`);
  await expect(message).toBeVisible();
  const view = await dialog.locator('[data-dialog-body]').evaluate((b) => {
    const r = b.getBoundingClientRect();
    return { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, window.innerHeight) };
  });
  for (const [what, box] of [['field', await field.boundingBox()], ['message', await message.boundingBox()]] as const) {
    expect(box!.y, `${label}: ${what} is above the visible part of the form`).toBeGreaterThanOrEqual(view.top - 1);
    expect(box!.y + box!.height, `${label}: ${what} is below the visible part of the form`).toBeLessThanOrEqual(view.bottom + 1);
  }
}

test('Record sale: an empty sale price is shown and focused, from the bottom of the form (SP-034)', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Brass lamp', quantity: 2, cost: '10' });
  await sizeWindow(page);
  await page.getByRole('button', { name: 'Record sale' }).first().click();
  const dialog = page.getByTestId('sale-form');
  const select = dialog.getByLabel('Item sold');
  await select.selectOption((await select.locator('option', { hasText: 'Brass lamp' }).first().getAttribute('value'))!);
  await scrollBody(dialog, 'bottom');
  await dialog.getByRole('button', { name: 'Record sale' }).click();
  await expectProblemShown(dialog, 'Sale price');
});

test('Record sale on a short computer window: a future date is shown, from the top of the form (SP-034)', async ({ page }) => {
  test.skip(isMobile(page), 'The computer case from the report (the message sat under the footer).');
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Brass lamp', quantity: 2, cost: '10' });
  await sizeWindow(page);
  await page.getByRole('button', { name: 'Record sale' }).first().click();
  const dialog = page.getByTestId('sale-form');
  const select = dialog.getByLabel('Item sold');
  await select.selectOption((await select.locator('option', { hasText: 'Brass lamp' }).first().getAttribute('value'))!);
  await dialog.getByLabel('Sale price').fill('25');
  const next = await page.evaluate(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await dialog.getByLabel('Sale date').fill(next);
  await scrollBody(dialog, 'top');
  await dialog.getByRole('button', { name: 'Record sale' }).click();
  await expectProblemShown(dialog, 'Sale date');
  await expect(dialog.getByRole('alert').filter({ hasText: 'can’t be in the future' })).toBeVisible();
});

test('Add item: an empty name is shown and focused, from the bottom of the form (SP-034)', async ({ page }) => {
  await onboard(page, 'Small business');
  await sizeWindow(page);
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const dialog = page.getByTestId('item-form');
  await scrollBody(dialog, 'bottom');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expectProblemShown(dialog, 'Item name');
});

test('Add stock: an empty quantity is shown and focused (SP-034)', async ({ page }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Tote bag', quantity: 2, cost: '10' });
  await openItem(page, 'Tote bag');
  await sizeWindow(page);
  await page.getByRole('button', { name: 'Add stock' }).click();
  const dialog = page.getByTestId('stock-dialog');
  await dialog.getByLabel('How many are you adding?').fill('');
  await scrollBody(dialog, 'bottom');
  await dialog.getByRole('button', { name: 'Add stock' }).click();
  await expectProblemShown(dialog, 'How many are you adding?');
});

test('Financial Planning, money set aside: an empty amount is shown and focused (SP-034)', async ({ page }) => {
  await onboard(page, 'Small business', true);
  await sizeWindow(page);
  await page.goto('./#/sales/planning');
  await page.getByTestId('entry-new').click();
  const dialog = page.getByTestId('entry-dialog');
  await scrollBody(dialog, 'bottom');
  await dialog.getByTestId('entry-save').click();
  await expectProblemShown(dialog, 'Amount');
});

test('Add item: a problem under a closed "More details" opens it and is shown and focused (SP-034)', async ({ page }) => {
  await onboard(page, 'Small business');
  await sizeWindow(page);
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Desk lamp');
  await dialog.getByLabel('Cost per item').fill('12');
  const more = dialog.getByRole('button', { name: 'More details' });
  await more.click();
  const next = await page.evaluate(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await dialog.getByLabel('Purchase date').fill(next);
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await scrollBody(dialog, 'top');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expectProblemShown(dialog, 'Purchase date');
});

test('Max Bid: Save at the top of the page shows a mistake typed lower down (SP-034)', async ({ page }) => {
  await onboard(page, 'Reseller');
  await sizeWindow(page);
  await nav(page, 'Inventory');
  await page.getByTestId('bids-link').click();
  await page.getByTestId('bid-new').first().click();
  await page.getByLabel('Lot name').fill('Pallet 9');
  const premium = page.getByTestId('bid-premium');
  await premium.fill('12,5');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(premium).not.toBeInViewport();
  await page.getByTestId('bid-save').click();
  await expect(premium).toBeFocused();
  await expect(premium).toHaveAttribute('aria-invalid', 'true');
  await expect(premium).toBeInViewport({ ratio: 1 });
  const errId = (await premium.getAttribute('aria-describedby'))!.split(' ').find((id) => id.endsWith('-err'))!;
  await expect(page.locator(`[id="${errId}"]`)).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);
});
