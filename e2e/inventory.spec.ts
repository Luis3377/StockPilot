import { expect, test } from '@playwright/test';
import { addItem, contrastRatio, isMobile, nav, onboard, openItem, solidPng, reloadWhenSaved } from './helpers';

// 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('add an item: inventory list and dashboard update', async ({ page }) => {
  await onboard(page, 'Reseller');
  await expect(page.getByTestId('get-started')).toBeVisible();
  await addItem(page, { name: 'Vintage Polaroid SX-70', quantity: 2, cost: '45.50', asking: '120', category: 'Cameras' });
  await expect(page.getByTestId('toast').filter({ hasText: 'Added "Vintage Polaroid SX-70"' })).toBeVisible();
  await expect(page.getByTestId('stat-inventory-cost-value')).toHaveText('$91.00');
  await expect(page.getByTestId('stat-selling-value-value')).toHaveText('$240.00');
  await expect(page.getByTestId('stat-in-stock-value')).toHaveText('2');
  await nav(page, 'Inventory');
  await expect(page.getByTestId('inventory-item')).toHaveCount(1);
  await expect(page.getByTestId('inventory-item')).toContainText('Vintage Polaroid SX-70');
});

test('validation explains what is missing and nothing is saved', async ({ page }) => {
  await onboard(page, 'Reseller');
  await page.getByRole('button', { name: 'Add your first item' }).click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByRole('textbox', { name: 'Quantity', exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog.getByText('Give the item a name')).toBeVisible();
  await expect(dialog.getByText('Enter what you paid per item')).toBeVisible();
  await expect(dialog.getByText('Enter how many you have')).toBeVisible();
  await dialog.getByLabel('Item name').fill('Thing');
  await dialog.getByRole('textbox', { name: 'Quantity', exact: true }).fill('1');
  await dialog.getByLabel('Cost per item').fill('abc');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog.getByText('Enter an amount like 12.50')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('get-started')).toBeVisible();
});

test('one submit shows every problem with the item form', async ({ page }) => {
  await onboard(page, 'Reseller');
  await page.getByRole('button', { name: 'Add your first item' }).click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Thing');
  await dialog.getByLabel('Cost per item').fill('-2');
  await dialog.getByLabel('Asking price').fill('abc');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog.getByText("Cost per item can't be negative.")).toBeVisible();
  await expect(dialog.getByText('Enter an amount like 12.50')).toBeVisible();
});

test('an asking price below cost or under the margin target is flagged', async ({ page }) => {
  await onboard(page, 'Reseller');
  await page.getByRole('button', { name: 'Add your first item' }).click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Cost per item').fill('2');
  await dialog.getByLabel('Asking price').fill('1.50');
  const hint = dialog.getByText("You'd lose $0.50 on each one before fees.");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveAttribute('data-tone', 'bad');
  await dialog.getByLabel('Asking price').fill('2.20');
  await expect(dialog.getByText('Only $0.20 profit per item before fees — a 9% margin, under your 15% target.')).toHaveAttribute('data-tone', 'warn');
  await dialog.getByLabel('Asking price').fill('5');
  await expect(dialog.getByText('$3.00 profit per item before selling fees')).not.toHaveAttribute('data-tone');
});

test('duplicate SKUs are rejected with a clear message', async ({ page }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Candle A', sku: 'CAN-1' });
  await page.getByRole('button', { name: 'Add item' }).first().click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Candle B');
  await dialog.getByLabel('Cost per item').fill('3');
  await dialog.getByRole('button', { name: /More details/ }).click();
  await dialog.getByLabel('SKU / ID').fill('can-1');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog.getByText('SKU "can-1" is already used by "Candle A".')).toBeVisible();
});

test('edit an item and see calculations update everywhere', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Desk lamp', quantity: 4, cost: '10', asking: '25' });
  await openItem(page, 'Desk lamp');
  await page.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Brass desk lamp');
  await dialog.getByRole('textbox', { name: 'Quantity', exact: true }).fill('5');
  await dialog.getByLabel('Cost per item').fill('12');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('item-title')).toHaveText('Brass desk lamp');
  await expect(page.getByTestId('item-quantity')).toHaveText('5');
  await expect(page.getByText('Inventory cost', { exact: true })).toBeVisible();
  await expect(page.getByText('$60.00').first()).toBeVisible();
  // The quantity change is logged.
  await expect(page.getByText('Edited: 4 → 5')).toBeVisible();
  await nav(page, 'Overview');
  await expect(page.getByTestId('stat-inventory-cost-value')).toHaveText('$60.00');
  await expect(page.getByTestId('stat-selling-value-value')).toHaveText('$125.00');
});

test('delete asks for confirmation and can be cancelled', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Keep or toss' });
  await openItem(page, 'Keep or toss');
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete item' }).click();
  const confirm = page.getByTestId('confirm-dialog');
  await expect(confirm).toContainText('Delete "Keep or toss"?');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('item-title')).toHaveText('Keep or toss');

  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete item' }).click();
  await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Delete item' }).click();
  await expect(page).toHaveURL(/#\/inventory$/);
  await expect(page.getByText('No inventory yet')).toBeVisible();
});

test('photos can be added, shown and kept after reload', async ({ page }) => {
  await onboard(page, 'Collector');
  await page.getByRole('button', { name: 'Add your first item' }).click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Signed baseball');
  await dialog.getByLabel('Cost per item').fill('80');
  await dialog.getByTestId('photo-input').setInputFiles([{ name: 'ball.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(dialog.getByText('Cover')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await nav(page, 'Collection');
  await expect(page.getByTestId('inventory-item').locator('img')).toHaveCount(1);
  await reloadWhenSaved(page);
  await expect(page.getByTestId('inventory-item').locator('img')).toHaveAttribute('src', /^data:image\/jpeg/);
});

test('search, filters and sorting return the right items', async ({ page }) => {
  await onboard(page, 'Reseller', true);
  await nav(page, 'Inventory');
  const items = page.getByTestId('inventory-item');
  await expect(items.first()).toBeVisible();
  const total = await items.count();
  expect(total).toBeGreaterThan(20);

  // Matches names and the "Candles" category (wax melts).
  await page.getByLabel('Search inventory').fill('candle');
  await expect(items).toHaveCount(5);
  await expect(page.getByTestId('result-count')).toContainText(`5 of ${total} items match`);

  await page.getByLabel('Search inventory').fill('');
  await page.getByLabel('Category').selectOption('Sneakers');
  await expect(items).toHaveCount(6);
  await page.getByLabel('Status').selectOption('out');
  await expect(items).toHaveCount(2);
  await expect(page.getByTestId('inventory-grid')).toContainText('Travis Scott');
  await expect(page.getByTestId('inventory-grid')).toContainText('Samba');

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(items).toHaveCount(total);
  await page.getByLabel('Status').selectOption('low');
  await expect(items).toHaveCount(4);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Location').selectOption('Card safe');
  await page.getByLabel('Sort').selectOption('name');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Charizard');
  await expect(items.nth(1)).toContainText('Umbreon');

  await page.getByLabel('Search inventory').fill('zzz-no-match');
  await expect(page.getByText('No items match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search & filters' }).click();
  await expect(items).toHaveCount(total);

  await page.getByRole('radio', { name: 'List view' }).click();
  await expect(page.getByTestId('inventory-list')).toBeVisible();
});

test('data is still there after closing and reopening the app', async ({ page, context }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Persistent soap bar', quantity: 12, cost: '1.75', asking: '6' });
  const reopened = await context.newPage();
  await reopened.goto('./');
  await expect(reopened.getByText('Small business mode')).toBeVisible();
  await reopened.goto('./#/inventory');
  await expect(reopened.getByTestId('inventory-item')).toContainText('Persistent soap bar');
  await page.close();
  await reopened.reload();
  await expect(reopened.getByTestId('inventory-item')).toHaveCount(1);
});

test('restock averages the cost, adjust quantity requires a reason', async ({ page }) => {
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Tote bag', quantity: 2, cost: '10' });
  await openItem(page, 'Tote bag');
  await page.getByRole('button', { name: 'Add stock' }).click();
  const stock = page.getByTestId('stock-dialog');
  await stock.getByLabel('How many are you adding?').fill('2');
  await stock.getByLabel('Cost per item for this batch').fill('14');
  await expect(stock).toContainText('$12.00');
  await stock.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByTestId('item-quantity')).toHaveText('4');

  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Adjust quantity' }).click();
  await stock.getByLabel('Quantity you actually have').fill('3');
  await stock.getByLabel('Reason').selectOption('Damaged');
  await stock.getByRole('button', { name: 'Save quantity' }).click();
  await expect(page.getByTestId('item-quantity')).toHaveText('3');
  await expect(page.getByText('Adjustment: 4 → 3')).toBeVisible();
});

test('a form opens with its own values, never the previous form’s, even for a moment', async ({ page }) => {
  // Forms used to reset in an effect that ran after they were painted: for a frame "Adjust quantity"
  // showed the last restock's 2, and typing straight away could be overwritten (CI saw "43" for "3").
  await onboard(page, 'Small business');
  await addItem(page, { name: 'Tote bag', quantity: 2, cost: '10' });
  await openItem(page, 'Tote bag');
  await page.getByRole('button', { name: 'Add stock' }).click();
  const stock = page.getByTestId('stock-dialog');
  await stock.getByLabel('How many are you adding?').fill('2');
  await stock.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByTestId('item-quantity')).toHaveText('4');
  // Note the field's value the moment the form appears in the page, before anything else can run.
  await page.evaluate(() => {
    const w = window as { firstValues?: string[] };
    w.firstValues = [];
    const obs = new MutationObserver(() => {
      const input = [...document.querySelectorAll<HTMLInputElement>('[data-testid="stock-dialog"] input')].find((i) =>
        [...(i.labels ?? [])].some((l) => l.textContent?.includes('Quantity you actually have')),
      );
      if (!input) return;
      w.firstValues!.push(input.value);
      obs.disconnect();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Adjust quantity' }).click();
  await expect(stock.getByLabel('Quantity you actually have')).toHaveValue('4');
  expect(await page.evaluate(() => (window as { firstValues?: string[] }).firstValues)).toEqual(['4']);
});

test('an item without a photo shows its name and figures straight away, also on a phone', async ({ page }) => {
  // SP-011: the placeholder used to be a screen-wide square on phones, pushing everything below the fold.
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Brass lamp', quantity: 1, cost: '12' });
  await openItem(page, 'Brass lamp');
  const box = (await page.getByTestId('item-photo-placeholder').boundingBox())!;
  if (isMobile(page)) expect(box.height).toBeLessThanOrEqual(100);
  else expect(Math.abs(box.height - box.width)).toBeLessThan(2); // a square beside the details
  await expect(page.getByTestId('item-title')).toHaveText('Brass lamp');
  await expect(page.getByTestId('item-title')).toBeInViewport();
  await expect(page.getByTestId('item-quantity')).toBeInViewport();
});

test('stock badges stay readable on bright and pale photos in both themes', async ({ page }) => {
  await onboard(page, 'Small business');
  const photos: [string, string][] = [
    ['Yellow tee', '#ffd400'],
    ['Orange tee', '#ff7a00'],
    ['White tee', '#ffffff'],
    ['Gray tee', '#9a9a9a'],
  ];
  for (const [name, color] of photos) {
    await addItem(page, { name, quantity: 2, cost: '5', lowStockAt: name === 'White tee' ? 0 : 3, photo: await solidPng(page, color) });
  }
  await nav(page, 'Inventory');
  const badges = page.getByTestId('inventory-grid').locator('[data-on-image]');
  await expect(badges).toHaveCount(4);
  await expect(page.getByTestId('inventory-grid')).toContainText('Low stock');
  await expect(page.getByTestId('inventory-grid')).toContainText('In stock');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (let i = 0; i < 4; i++) {
      const { fg, bg } = await badges.nth(i).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { fg: cs.color, bg: cs.backgroundColor };
      });
      // An opaque pill means the photo behind it can't wash the text out.
      expect(bg, 'badge background must be opaque').toMatch(/^rgb\(/);
      expect(contrastRatio(fg, bg)).toBeGreaterThan(7);
    }
  }
});

test('on phones the floating Add button never covers the last item cards', async ({ page }) => {
  test.skip(!isMobile(page), 'phone-only button');
  await onboard(page, 'Reseller', true);
  await nav(page, 'Inventory');
  const fab = page.getByTestId('fab-add-item');
  const overlaps = async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(100);
    const button = (await fab.boundingBox())!;
    const cards = await page.getByTestId('inventory-item').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    return cards.filter(
      (c) => c.right > button.x && c.left < button.x + button.width && c.bottom > button.y && c.top < button.y + button.height,
    ).length;
  };
  await expect(page.getByTestId('inventory-item').first()).toBeVisible();
  expect(await overlaps()).toBe(0);
  await page.getByRole('radio', { name: 'List view' }).click();
  await expect(page.getByTestId('inventory-list')).toBeVisible();
  expect(await overlaps()).toBe(0);
});
