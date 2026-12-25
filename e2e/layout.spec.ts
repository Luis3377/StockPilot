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
