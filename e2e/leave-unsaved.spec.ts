// SP-041: leaving the Max Bid calculator with unsaved typing asks first, in the dialogs' words
// (SP-023), whichever way you leave: the menu (sidebar or bottom tabs), a link on the page, or
// the browser's Back. "Keep editing" stays with everything as typed; "Discard" goes on. An
// untouched form, or one typed in and cleared again, leaves without asking.

import { expect, test, type Page } from '@playwright/test';
import { nav, onboard } from './helpers';

async function newCalculation(page: Page) {
  await nav(page, 'Inventory');
  await page.getByTestId('bids-link').click();
  await expect(page.getByRole('heading', { name: 'Max bid calculator' })).toBeVisible();
  await page.getByTestId('bid-new').first().click();
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);
}

const question = (page: Page) => page.getByTestId('leave-confirm');

async function expectAsked(page: Page) {
  await expect(question(page)).toBeVisible();
  await expect(question(page).getByRole('heading', { name: 'Discard what you’ve typed?' })).toBeVisible();
  await expect(question(page)).toContainText('Nothing in this form has been saved yet.');
  // The safe answer has the focus, as in the dialogs.
  await expect(question(page).getByRole('button', { name: 'Keep editing' })).toBeFocused();
}

test('SP-041: going to another screen from a new calculation with typing asks; Keep editing keeps it all, Discard goes on', async ({ page }) => {
  await onboard(page, 'Reseller');
  await newCalculation(page);
  // Cowork's steps: a lot name and a premium, then Smart Insights in the menu.
  await page.getByLabel('Lot name').fill('Storage unit B-14');
  await page.getByTestId('bid-premium').fill('12.5');
  await page.getByTestId('bid-total-value').fill('1000');
  const result = await page.getByTestId('bid-max').innerText();
  await nav(page, 'Smart Insights');
  await expectAsked(page);

  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(question(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);
  await expect(page.getByLabel('Lot name')).toHaveValue('Storage unit B-14');
  await expect(page.getByTestId('bid-premium')).toHaveValue('12.5');
  await expect(page.getByTestId('bid-total-value')).toHaveValue('1000');
  await expect(page.getByTestId('bid-max')).toHaveText(result);
  // Escape answers "Keep editing" too.
  await nav(page, 'Smart Insights');
  await expectAsked(page);
  await page.keyboard.press('Escape');
  await expect(question(page)).toBeHidden();
  await expect(page.getByLabel('Lot name')).toHaveValue('Storage unit B-14');

  // Discard: on to Smart Insights; a new calculation starts empty, and nothing was saved.
  await nav(page, 'Smart Insights');
  await expectAsked(page);
  await question(page).getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/#\/insights$/);
  await expect(question(page)).toBeHidden();
  await newCalculation(page);
  await expect(page.getByLabel('Lot name')).toHaveValue('');
  await expect(page.getByTestId('bid-premium')).toHaveValue('0');
  await page.goto('./#/inventory/bids');
  await expect(page.getByText('Storage unit B-14')).toHaveCount(0);
});

test('SP-041: the browser’s Back and the page’s own link ask too; the address stays put while asking', async ({ page }) => {
  await onboard(page, 'Reseller');
  await newCalculation(page);
  await page.getByLabel('Lot name').fill('Estate sale lot');

  await page.goBack();
  await expectAsked(page);
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);
  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Lot name')).toHaveValue('Estate sale lot');
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);

  // The "Max bid plans" link at the top of the page.
  await page.getByRole('link', { name: 'Max bid plans' }).click();
  await expectAsked(page);
  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Lot name')).toHaveValue('Estate sale lot');

  // Back, then Discard: where Back was going (the list of plans), with the history intact.
  await page.goBack();
  await expectAsked(page);
  await question(page).getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/#\/inventory\/bids$/);
  await expect(page.getByRole('heading', { name: 'Max bid calculator' })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/#\/inventory\/bids\/new$/);
  await expect(page.getByLabel('Lot name')).toHaveValue('');
});

test('SP-041: an untouched form, or one typed in and cleared again, leaves without asking', async ({ page }) => {
  await onboard(page, 'Reseller');
  await newCalculation(page);
  await nav(page, 'Smart Insights');
  await expect(page).toHaveURL(/#\/insights$/);
  await expect(question(page)).toHaveCount(0);

  await newCalculation(page);
  await page.getByLabel('Lot name').fill('Typed, then deleted');
  await page.getByTestId('bid-premium').fill('15');
  await page.getByLabel('Lot name').fill('');
  // The premium starts at 0; emptying it isn't work to lose either.
  await page.getByTestId('bid-premium').fill('');
  await nav(page, 'Smart Insights');
  await expect(page).toHaveURL(/#\/insights$/);
  await expect(question(page)).toHaveCount(0);

  await newCalculation(page);
  await page.goBack();
  await expect(page).toHaveURL(/#\/inventory\/bids$/);
  await expect(question(page)).toHaveCount(0);
});

test('SP-041: a saved plan asks only while it has changes; saving never asks', async ({ page }) => {
  await onboard(page, 'Reseller');
  await newCalculation(page);
  await page.getByLabel('Lot name').fill('Pallet 7');
  await page.getByTestId('bid-total-value').fill('800');
  // Saving moves to the saved plan's own address without asking.
  await page.getByTestId('bid-save').click();
  await expect(page).toHaveURL(/#\/inventory\/bids\/(?!new)[^/]+$/);
  await expect(question(page)).toHaveCount(0);

  // Saved and unchanged: leaves at once.
  await nav(page, 'Smart Insights');
  await expect(page).toHaveURL(/#\/insights$/);
  await page.goBack();
  await expect(page.getByLabel('Lot name')).toHaveValue('Pallet 7');

  // Changed: asks; after saving the change, it doesn't.
  await page.getByLabel('Lot name').fill('Pallet 7 (returns)');
  await expect(page.getByTestId('bid-unsaved')).toBeVisible();
  await nav(page, 'Smart Insights');
  await expectAsked(page);
  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await page.getByTestId('bid-save').click();
  await expect(page.getByTestId('bid-unsaved')).toBeHidden();
  await nav(page, 'Smart Insights');
  await expect(page).toHaveURL(/#\/insights$/);
  await expect(question(page)).toHaveCount(0);
});
