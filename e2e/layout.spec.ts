// Layout checks from the post-deploy QA (2026-12-25): dialog spacing (SP-027).

import { expect, test } from '@playwright/test';
import { addItem, nav, onboard } from './helpers';

// SP-027: the dialog footer's bottom padding was overridden by the safe-area class (0 on computers),
// so the buttons touched the bottom edge.
test('dialog buttons have room below them; the phone tab bar keeps its safe-area padding', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Lamp', quantity: 2, cost: '10' });
  await nav(page, 'Inventory');
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const dialog = page.getByTestId('item-form');
  await expect(dialog).toBeVisible();
  const gap = await dialog.evaluate((el) => {
    const panel = el.closest('[role="dialog"]') ?? el;
    const buttons = [...panel.querySelectorAll('button')].filter((b) => /Add item|Cancel/.test(b.textContent ?? ''));
    const lowest = Math.max(...buttons.map((b) => b.getBoundingClientRect().bottom));
    const footer = buttons[0].closest('.border-t') as HTMLElement;
    return { below: Math.round(panel.getBoundingClientRect().bottom - lowest), padding: parseFloat(getComputedStyle(footer).paddingBottom) };
  });
  expect(gap.padding).toBeGreaterThanOrEqual(12);
  expect(gap.below).toBeGreaterThanOrEqual(12);
});

test('the phone tab bar still pads for the home indicator only', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The tab bar is shown on phones.');
  await onboard(page, 'Reseller');
  const nav = page.locator('nav.fixed');
  await expect(nav).toBeVisible();
  // No home indicator in the emulator: the safe-area inset is 0, so is the padding (unchanged).
  expect(await nav.evaluate((el) => getComputedStyle(el).paddingBottom)).toBe('0px');
});

// SP-023: Esc, ✕ and Cancel closed a filled-in form at once and the typing was lost.
test.describe('unfinished forms ask before closing (SP-023)', () => {
  test('Add item: Esc asks; Keep editing keeps the typing; Discard closes', async ({ page }) => {
    await onboard(page, 'Reseller');
    await nav(page, 'Inventory');
    const open = () => page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
    await open();
    const dialog = page.getByTestId('item-form');
    await dialog.getByLabel('Item name').fill('Brass lamp');
    await page.keyboard.press('Escape');
    const ask = page.getByRole('alertdialog', { name: 'Discard what you’ve typed?' });
    await expect(ask).toBeVisible();
    await expect(ask.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    // Esc on the question means "keep editing".
    await page.keyboard.press('Escape');
    await expect(ask).toBeHidden();
    await expect(dialog.getByLabel('Item name')).toHaveValue('Brass lamp');
    await expect(dialog.getByLabel('Item name')).toBeFocused();
    // The close button asks too.
    await dialog.getByRole('button', { name: 'Close' }).click();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog.getByLabel('Item name')).toHaveValue('Brass lamp');
    // And Cancel.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('inventory-item')).toHaveCount(0);
    // Opened again, the form is empty and closes at once while untouched.
    await open();
    await expect(dialog.getByLabel('Item name')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(ask).toBeHidden();
    await expect(page.getByRole('button', { name: /^Add (item|your first item)$/ }).first()).toBeFocused();
  });

  test('Add bulk lot and Record sale ask before losing typing', async ({ page }) => {
    await onboard(page, 'Reseller');
    await addItem(page, { name: 'Lamp', quantity: 2, cost: '10' });
    await nav(page, 'Inventory');
    await page.getByRole('button', { name: 'Add bulk lot' }).first().click();
    const lot = page.getByTestId('lot-dialog');
    await lot.getByLabel('Lot name').fill('Estate box');
    await page.keyboard.press('Escape');
    const ask = page.getByRole('alertdialog', { name: 'Discard what you’ve typed?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(lot).toBeHidden();

    await nav(page, 'Sales & Profit');
    await page.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
    const sale = page.getByTestId('sale-form');
    await sale.getByLabel('Sale price').fill('25');
    await sale.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(sale.getByLabel('Sale price')).toHaveValue('25');
  });
});
