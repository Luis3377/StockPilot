// Smaller observations from the post-deploy QA (2026-12-25). Each test failed before its fix.

import { expect, test, type Locator } from '@playwright/test';
import { addItem, cancelAndDiscard, dismissWelcome, isMobile, nav, onboard, openItem } from './helpers';

test('Collector mode’s first screen doesn’t promote sales when sales tracking is off', async ({ page }) => {
  await onboard(page, 'Collector');
  const start = page.getByTestId('get-started');
  await expect(start).toBeVisible();
  await expect(start).not.toContainText('Record sales');
  await expect(start).not.toContainText('fees and shipping');
  await expect(start).toContainText('what it’s worth');
});

test('the other modes still explain recording sales on the first screen', async ({ page }) => {
  await onboard(page, 'Small business');
  await expect(page.getByTestId('get-started')).toContainText('Record sales');
});

test('the Max Bid page doesn’t mention the AI scanner when it’s switched off', async ({ page }) => {
  await onboard(page, 'Reseller');
  await page.goto('./#/inventory/bids/new');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Resale value: your estimates')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/AI scanner|scanner/i);
});

test('the Discrepancies tile says “No count yet” before any count, not “Nothing missing”', async ({ page }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Hoodie', quantity: 4, cost: '18' });
  await expect(page.getByTestId('stat-discrepancy-value')).toHaveText('No count yet');
  // After a count that matches, it is "Nothing missing".
  await nav(page, 'Count Check');
  await page.getByRole('button', { name: 'Start counting 1 item' }).click();
  await page.getByLabel('Counted quantity for Hoodie').fill('4');
  await page.getByLabel('Counted quantity for Hoodie').press('Enter');
  await page.getByRole('button', { name: 'Review & finish' }).click();
  await page.getByTestId('count-review').getByRole('button', { name: 'Finish without changes' }).click();
  await expect(page.getByText('Past counts')).toBeVisible();
  await nav(page, 'Overview');
  await expect(page.getByTestId('stat-discrepancy-value')).toHaveText('Nothing missing');
});

test('Settings → About doesn’t call the app a prototype', async ({ page }) => {
  await onboard(page, 'Reseller');
  await nav(page, 'Settings');
  await expect(page.getByTestId('app-version')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/prototype/i);
});

test('onboarding step 2 starts at the top of the screen on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Phone layout: step 1 is taller than the screen.');
  await page.goto('./');
  await page.getByRole('radio', { name: /^Small business Mode/ }).click();
  const next = page.getByRole('button', { name: 'Continue' });
  await next.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await next.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Where your inventory is saved' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('dialogs put the first focus on the first field, not on ✕', async ({ page }, info) => {
  test.skip(isMobile(page) || info.project.name === 'mobile', 'Phones don’t focus a field on open (it would pop the keyboard).');
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Hoodie', quantity: 4, cost: '18' });
  await nav(page, 'Sales & Profit');
  await page.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
  await expect(page.getByTestId('sale-form').getByLabel('Item sold')).toBeFocused();
  await page.keyboard.press('Escape');

  await nav(page, 'Count Check');
  await page.getByRole('button', { name: 'Start counting 1 item' }).click();
  await page.getByLabel('Counted quantity for Hoodie').fill('3');
  await page.getByLabel('Counted quantity for Hoodie').press('Enter');
  await page.getByRole('button', { name: 'Review & finish' }).click();
  await expect(page.getByTestId('count-review').getByLabel('Apply adjustment for Hoodie')).toBeFocused();
});

test('“Choose a reason” is shown with the adjustments, and goes once every reason is chosen', async ({ page }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Hoodie', quantity: 4, cost: '18' });
  await addItem(page, { name: 'Mug', quantity: 6, cost: '3.25' });
  await nav(page, 'Count Check');
  await page.getByRole('button', { name: 'Start counting 2 items' }).click();
  await page.getByLabel('Counted quantity for Hoodie').fill('3');
  await page.getByLabel('Counted quantity for Hoodie').press('Enter');
  await page.getByLabel('Counted quantity for Mug').fill('5');
  await page.getByLabel('Counted quantity for Mug').press('Enter');
  await page.getByRole('button', { name: 'Review & finish' }).click();
  const review = page.getByTestId('count-review');
  await review.getByRole('button', { name: 'Apply 2 adjustments & finish' }).click();
  const summary = review.getByTestId('review-missing-reasons');
  await expect(summary).toHaveText('Choose a reason for 2 adjustments before applying.');
  // The first one without a reason gets the focus, and no toast covers the buttons.
  await expect(review.getByLabel('Reason for Hoodie')).toBeFocused();
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await review.getByLabel('Reason for Hoodie').selectOption('Lost');
  await expect(summary).toHaveText('Choose a reason for 1 adjustment before applying.');
  await review.getByLabel('Reason for Mug').selectOption('Damaged');
  await expect(summary).toBeHidden();
});

test('switching to Small business later sets the low-stock default, and says so', async ({ page }) => {
  await onboard(page, 'Reseller');
  await nav(page, 'Settings');
  const field = page.getByLabel('Default low-stock alert for new items');
  await expect(field).toHaveValue('');
  await page.locator('[data-testid="mode-switcher"]:visible').click();
  await page.getByRole('menuitemradio', { name: /Small business/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'New items get a low-stock alert at 5' })).toBeVisible();
  await expect(field).toHaveValue('5');
});

test('Financial Planning history shows amounts with the currency symbol', async ({ page }) => {
  await onboard(page, 'Reseller', true);
  await page.goto('./#/sales/planning');
  await expect(page.getByTestId('planning-log')).toContainText('$150.00');
  await expect(page.getByTestId('planning-log')).not.toContainText(/ 150\.00/);
});

test('Year-End Review opens on this year for a new customer with last year’s stock but no sales', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('radio', { name: /^Reseller Mode/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /Start with my own inventory/ }).click();
  await dismissWelcome(page);
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const form = page.getByTestId('item-form');
  await form.getByLabel('Item name').fill('Old stock');
  await form.getByLabel('Cost per item').fill('10');
  const date = form.getByLabel('Purchase date');
  if (!(await date.isVisible())) await form.getByRole('button', { name: /More details/ }).click();
  await date.fill(`${new Date().getFullYear() - 1}-06-01`);
  await form.getByRole('button', { name: 'Add item' }).click();
  await expect(form).toBeHidden();
  await page.goto('./#/sales/year-end');
  await expect(page.getByTestId('year-select')).toHaveValue(new Date().getFullYear().toString());
  // Last year's review is still a choice.
  await expect(page.getByTestId('year-select').locator('option', { hasText: String(new Date().getFullYear() - 1) })).toHaveCount(1);
});

// Same root cause as SP-018: whole numbers were read with Number(), so "1e3" became 1000.
test('quantities and counts refuse unclear numbers and say why, instead of changing them', async ({ page }) => {
  await onboard(page, 'Small business');
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const form = page.getByTestId('item-form');
  await form.getByLabel('Item name').fill('Hoodie');
  const qty = form.getByRole('textbox', { name: 'Quantity', exact: true });
  await qty.fill('1e3');
  await expect(form).toContainText('Enter a number, like 3.');
  await form.getByRole('button', { name: 'Add item' }).click();
  await expect(form).toBeVisible();
  // After Save it says the same thing, once (it changed to "Enter a whole number").
  await expect(form.getByText('Enter a number, like 3.')).toHaveCount(1);
  await expect(form).not.toContainText('Enter a whole number');
  await expect(qty).toBeFocused();
  await qty.fill('2.5');
  await form.getByRole('button', { name: 'Add item' }).click();
  await expect(form.getByText('Use a whole number, like 3.')).toHaveCount(1);
  await qty.fill('4');
  await form.getByLabel('Cost per item').fill('18');
  await form.getByRole('button', { name: 'Add item' }).click();
  await expect(form).toBeHidden();

  await nav(page, 'Count Check');
  await page.getByRole('button', { name: 'Start counting 1 item' }).click();
  const count = page.getByLabel('Counted quantity for Hoodie');
  await count.fill('1e3');
  await count.press('Enter');
  // The same words as every other quantity field (RC2 retest: 1e3 had two different messages).
  await expect(page.getByTestId('count-row')).toContainText('Enter a number, like 3.');
  await expect(count).toHaveValue('1e3');
  await count.fill('1.5');
  await count.press('Enter');
  await expect(page.getByTestId('count-row')).toContainText('Use a whole number, like 3.');
  await count.fill('3');
  await count.press('Enter');
  await expect(page.getByTestId('count-row')).not.toContainText('like 3.');
  await expect(count).toHaveValue('3');
});

test('whole-number settings refuse fractions instead of rounding them', async ({ page }) => {
  await onboard(page, 'Small business');
  await nav(page, 'Settings');
  const days = page.getByLabel('Slow-moving after');
  await days.fill('1.5');
  await days.blur();
  await expect(page.locator('#alerts')).toContainText('Use a whole number, like 3.');
  const low = page.getByLabel('Default low-stock alert for new items');
  await low.fill('2.5');
  await low.blur();
  await expect(page.locator('#alerts').getByText('Use a whole number, like 3.')).toHaveCount(2);
  await page.reload();
  await expect(page.getByLabel('Slow-moving after')).toHaveValue('60');
  await expect(page.getByLabel('Default low-stock alert for new items')).toHaveValue('5');
});

test('Insights for a collector who doesn’t sell: nothing about sales or asking prices', async ({ page }) => {
  await onboard(page, 'Collector');
  await addItem(page, { name: 'Charizard card', quantity: 1, cost: '40' });
  await nav(page, 'Smart Insights');
  const main = page.getByRole('main');
  await expect(main).toContainText('1 in-stock item has no market value yet.');
  await expect(main).not.toContainText(/asking price|without a sale|Sitting the longest|sales records/);
  await expect(main.getByText('Running low')).toBeVisible();
});

// RC2 retest follow-up: after Save, a typed "1e3" said "Quantity sold is required." (it isn't empty),
// and in Add stock the message from the last Save stayed up while typing. Every quantity field now
// says the same thing while typing and after Save.
test('quantity fields say the same thing while typing and after Save: sale, add stock, adjust', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Lamp', quantity: 5, cost: '10' });

  const expectSame = async (field: Locator, save: Locator) => {
    const message = async () => {
      const id = ((await field.getAttribute('aria-describedby')) ?? '').split(' ').find((i) => i.endsWith('-err'));
      return id ? page.locator(`[id="${id}"]`).innerText() : null;
    };
    for (const [typed, says] of [['1e3', 'Enter a number, like 3.'], ['1.5', 'Use a whole number, like 3.'], ['-2', 'Must be at least 1.']] as const) {
      await field.fill(typed);
      await expect.poll(message).toBe(says);
      await save.click();
      await expect(field).toBeFocused();
      await expect.poll(message).toBe(says);
    }
  };

  await page.getByRole('button', { name: 'Record sale' }).first().click();
  const sale = page.getByTestId('sale-form');
  const select = sale.getByLabel('Item sold');
  await select.selectOption((await select.locator('option', { hasText: 'Lamp' }).first().getAttribute('value'))!);
  await sale.getByLabel('Sale price').fill('20');
  await expectSame(sale.getByLabel('Quantity sold'), sale.getByRole('button', { name: 'Record sale' }));
  await cancelAndDiscard(page, sale);

  await openItem(page, 'Lamp');
  await page.getByRole('button', { name: 'Add stock' }).click();
  const stock = page.getByTestId('stock-dialog');
  await expectSame(stock.getByLabel('How many are you adding?'), stock.getByRole('button', { name: 'Add stock' }));
  // A good number clears the message at once.
  await stock.getByLabel('How many are you adding?').fill('2');
  await expect(stock.getByLabel('How many are you adding?')).toHaveAttribute('aria-invalid', 'false');
  await cancelAndDiscard(page, stock);

  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Adjust quantity' }).click();
  const adjust = page.getByTestId('stock-dialog');
  const have = adjust.getByLabel('Quantity you actually have');
  await have.fill('1e3');
  await adjust.getByRole('button', { name: 'Save quantity' }).click();
  await expect(adjust.getByText('Enter a number, like 3.')).toHaveCount(1);
  await expect(adjust).not.toContainText('is required');
});
