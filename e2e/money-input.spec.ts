import { expect, test } from '@playwright/test';
import { nav, onboard } from './helpers';

// SP-018: "12,50" used to be saved as 1,250.00 because every comma was dropped. Unclear amounts
// are now refused with an explanation, valid US amounts still work, and the CSV preview shows
// the amounts that will be saved so a wrong value can be caught before importing.

test('the item form refuses a decimal comma and explains why', async ({ page }) => {
  await onboard(page, 'Reseller');
  await nav(page, 'Inventory');
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByLabel('Item name').fill('Comma lamp');
  await dialog.getByLabel('Cost per item').fill('12,50');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Use a period for cents, like 12.50.', { exact: false })).toBeVisible();
  await expect(dialog.getByLabel('Cost per item')).toHaveAttribute('aria-invalid', 'true');

  // A valid US amount with a thousands separator is kept exactly.
  await dialog.getByLabel('Cost per item').fill('1,250.00');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('inventory-item').filter({ hasText: 'Comma lamp' })).toContainText('$1,250.00');
});

test('the CSV preview shows the amounts to be saved and refuses unclear ones', async ({ page }) => {
  await onboard(page, 'Reseller');
  await nav(page, 'Inventory');
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByTestId('import-dialog');
  const csv = [
    'name,quantity,unit_cost,asking_price',
    'Grouped lamp,1,"1,234.50","1,500"',
    'Plain mug,2,3.25,',
    'Comma vase,1,"12,50",20',
  ].join('\n');
  await dialog.getByTestId('import-file').setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(dialog.getByTestId('import-summary')).toContainText('2New items');
  await expect(dialog).toContainText('Row 4: Unit cost "12,50" isn\'t a clear amount. Use a period for cents, like 12.50.');
  const rows = dialog.getByTestId('import-preview-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Grouped lamp' })).toContainText('$1,234.50');
  await expect(rows.filter({ hasText: 'Grouped lamp' })).toContainText('$1,500.00');
  await expect(rows.filter({ hasText: 'Plain mug' })).toContainText('$3.25');
  await dialog.getByRole('button', { name: 'Import 2 items' }).click();
  // The card shows the asking price; the item page shows the cost that was saved.
  const card = page.getByTestId('inventory-item').filter({ hasText: 'Grouped lamp' });
  await expect(card).toContainText('$1,500.00');
  await card.click();
  await expect(page.getByRole('main')).toContainText('$1,234.50');
});
