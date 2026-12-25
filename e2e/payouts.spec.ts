// Marketplace Payout Reconciliation (Signature Feature 2), with sanitized eBay reports from
// src/marketplace/fixtures. No marketplace is contacted: reports are files the user imports.

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { addItem, nav, noHorizontalOverflow, onboard, reloadWhenSaved } from './helpers';
import { fixture, FEB, MAR, PAYOUTS, RECORDED, recordEbaySale, setUpSeller, importReport } from './payoutHelpers';

const payoutLink = (page: Page, date: string) => page.getByRole('link', { name: new RegExp(`eBay · ${date}`) }).filter({ visible: true }).first();

test('import previews the report first, then reconciles an exact payout to the cent', async ({ page }) => {
  await setUpSeller(page);
  await nav(page, 'Sales & Profit');
  await page.getByTestId('payouts-link').click();
  await expect(page.getByRole('heading', { name: 'Payout Reconciliation' })).toBeVisible();

  // Preview: nothing is saved until Import.
  await page.getByRole('button', { name: 'Import eBay report' }).first().click();
  const d = page.getByTestId('payout-import');
  await expect(d).toContainText('eBay transaction report: Seller Hub → Payments → Reports');
  await d.getByTestId('payout-file').setInputFiles(fixture(FEB));
  const preview = d.getByTestId('payout-import-preview');
  await expect(preview).toContainText('eBay transaction report · Jan 28, 2026 – Feb 14, 2026');
  await expect(preview).toContainText('10 new transactions');
  await expect(preview).toContainText(/Orders: 6\s*\$428\.35/);
  await expect(preview).toContainText(/Refunds: 1\s*−\$15\.50/);
  await expect(preview).toContainText('Importing doesn’t create or change any sales');
  await noHorizontalOverflow(page);
  await d.getByTestId('payout-import-run').click();
  await importReport(page, PAYOUTS);

  await expect(page.getByTestId('payout-count')).toContainText('4');
  await expect(page.getByTestId('payout-not-paid')).toContainText('$31.70');
  await expect(page.getByTestId('payout-not-paid')).toContainText('on hold by eBay');
  await noHorizontalOverflow(page);

  await payoutLink(page, 'Feb 2, 2026').click();
  await expect(page.getByTestId('payout-status')).toContainText('Reconciled');
  await expect(page.getByTestId('payout-status')).toContainText('Your records and the payout agree to the cent.');
  const calc = page.getByTestId('payout-calculation');
  await expect(calc.getByTestId('expected-sales')).toContainText('$300.00');
  await expect(calc.getByTestId('expected-fees')).toContainText('−$40.07');
  await expect(calc.getByTestId('expected-labels')).toContainText('−$9.45');
  await expect(calc.getByTestId('payout-expected')).toContainText('$250.48');
  await expect(calc.getByTestId('payout-actual')).toContainText('$250.48');
  await expect(calc.getByTestId('payout-difference')).toContainText('$0.00');
  await expect(page.getByTestId('payout-profit')).toContainText('$300.00 sales − $125.00 what the items cost you');
  await expect(page.getByTestId('payout-transactions').getByTestId('payout-txn')).toHaveCount(3);
  await expect(page.getByTestId('payout-transactions')).toContainText('Matched to the sale of Nike Air Max 90 size 10');
  await noHorizontalOverflow(page);
});

test('an incorrect payout explains every cent, and decisions are recorded with a reason', async ({ page }) => {
  await setUpSeller(page);
  await importReport(page, FEB);
  await importReport(page, PAYOUTS);
  await payoutLink(page, 'Feb 9, 2026').click();

  await expect(page.getByTestId('payout-status')).toContainText('Unreconciled');
  const calc = page.getByTestId('payout-calculation');
  await expect(calc.getByTestId('expected-refunds')).toContainText('−$15.50');
  await expect(calc.getByTestId('payout-expected')).toContainText('$39.76');
  await expect(calc.getByTestId('payout-actual')).toContainText('$77.82');
  await expect(calc.getByTestId('payout-difference')).toContainText('+$38.06');
  await expect(calc.getByTestId('payout-unexplained')).toContainText('$0.00');

  const findings = page.getByTestId('payout-finding');
  await expect(findings).toHaveCount(3);
  await expect(findings.nth(0)).toContainText('Possible explanation');
  await expect(findings.nth(0)).toContainText('Sale not recorded in StockPilot: order 11-00004-00004');
  await expect(findings.nth(0)).toContainText('+$42.11');
  await expect(findings.nth(1)).toContainText('Confirmed');
  await expect(findings.nth(1)).toContainText('Marketplace fees differ: order 11-00003-00003');
  await expect(findings.nth(1)).toContainText('Promoted Listings - General fee');
  await expect(findings.nth(1)).toContainText('−$3.65');
  await expect(findings.nth(2)).toContainText('Shipping label cost differs');
  await expect(findings.nth(2)).toContainText('−$0.40');
  await expect(page.getByTestId('payout-explanation')).toContainText('Difference: +$38.06 (the payout is higher than expected).');

  // The refund is an adjustment to review; marking it needs a reason.
  const adjustment = page.getByTestId('payout-adjustment');
  await expect(adjustment).toContainText('Refund');
  await expect(adjustment).toContainText('Sale: Sony WH-1000XM4 headphones');
  await adjustment.getByRole('button', { name: 'Mark reviewed…' }).click();
  const reason = page.getByTestId('reason-dialog');
  await reason.getByTestId('reason-save').click();
  await expect(reason).toContainText('Say why');
  await reason.getByRole('button', { name: 'Edited the sale to reflect it' }).click();
  await reason.getByTestId('reason-save').click();
  await expect(reason).toBeHidden();
  await expect(adjustment).toContainText('Reviewed: “Edited the sale to reflect it”');

  // Record the missing sale through the normal sale form, pre-filled from eBay's order.
  await addItemForMissingSale(page);
  await payoutLinkAfterNav(page, 'Feb 9, 2026');
  // A labelled suggestion (eBay's custom label equals the item's SKU), confirmed by recording the sale.
  await expect(findings.nth(0).getByTestId('suggested-item')).toContainText('Suggested item (not confirmed): Pokemon card lot, because its SKU matches eBay’s custom label “CC-004”');
  await findings.nth(0).getByTestId('record-suggested').click();
  const sale = page.getByTestId('sale-form');
  await expect(sale.getByLabel('Order number (optional)')).toHaveValue('11-00004-00004');
  await expect(sale.getByLabel('Sale price')).toHaveValue('49.00');
  await expect(sale.getByLabel('Marketplace fees')).toHaveValue('6.89');
  await expect(sale.getByLabel('Item sold').locator('option:checked')).toHaveText(/Pokemon card lot/);
  // Added today for a February sale: the purchase date is corrected explicitly.
  await sale.getByTestId('sale-fix-purchase-date').click();
  await expect(sale.getByTestId('sale-before-purchase')).toBeHidden();
  await sale.getByRole('button', { name: 'Record sale' }).click();
  await expect(sale).toBeHidden();
  await expect(findings).toHaveCount(2);
  await expect(calc.getByTestId('payout-difference')).toContainText('−$4.05');

  // Accept what's left, with a reason. The difference stays visible.
  await page.getByTestId('accept-difference').click();
  await reason.getByLabel('Reason').fill('Fees and label were higher than I entered; will fix next month');
  await reason.getByTestId('reason-save').click();
  await expect(page.getByTestId('payout-status')).toContainText('Reconciled');
  await expect(page.getByTestId('payout-status')).toContainText('Difference of −$4.05 explained by you');
  await expect(calc.getByTestId('payout-difference')).toContainText('−$4.05');
  await expect(page.getByTestId('payout-history')).toContainText('Accepted a difference of −$4.05 on payout 5000000002. Reason: “Fees and label were higher than I entered; will fix next month”.');

  // Saved on the device.
  await reloadWhenSaved(page);
  await expect(page.getByTestId('payout-status')).toContainText('Reconciled');

  // Withdrawing the decision reopens it.
  await page.getByRole('button', { name: 'Withdraw' }).first().click();
  await expect(page.getByTestId('payout-status')).toContainText('Unreconciled');
});

async function addItemForMissingSale(page: Page) {
  await nav(page, 'Inventory');
  await addItem(page, { name: 'Pokemon card lot', quantity: 1, cost: '10', sku: 'CC-004' });
}

async function payoutLinkAfterNav(page: Page, date: string) {
  await page.goto('./#/sales/payouts');
  await payoutLink(page, date).click();
}

test('suggested matches need confirmation; a later report fills in held funds', async ({ page }) => {
  // The Nike sale was recorded without its order number.
  await onboard(page, 'Reseller');
  const nike = RECORDED[0];
  await addItem(page, { name: nike.name, quantity: 1, cost: nike.cost, sku: nike.sku });
  await recordEbaySale(page, nike, false);
  await importReport(page, FEB);
  await importReport(page, PAYOUTS);
  await payoutLink(page, 'Feb 2, 2026').click();
  const finding = page.getByTestId('payout-finding').filter({ hasText: '11-00001-00001' });
  await expect(finding.getByTestId('match-candidate')).toContainText('Same SKU (SNK-001)');
  await finding.getByRole('button', { name: 'It’s this sale' }).click();
  await expect(page.getByTestId('payout-transactions')).toContainText('Matched to the sale of Nike Air Max 90 size 10');
  await expect(page.getByTestId('payout-transactions')).toContainText('(confirmed by you)');

  // March's report pays out the held Pyrex order and shows a payout with a missing row.
  await importReport(page, MAR);
  await expect(page.getByTestId('not-paid-out')).toHaveCount(0);
  await payoutLink(page, 'Mar 2, 2026').click();
  await expect(page.getByTestId('payout-finding').first()).toContainText('Payout is larger than the transactions imported for it');
  await expect(page.getByTestId('payout-finding').first()).toContainText('+$7.50');
});

test('duplicate, unsupported and broken files are explained and nothing is imported', async ({ page }) => {
  await onboard(page, 'Reseller');
  await importReport(page, FEB);
  await page.getByRole('button', { name: 'Import eBay report' }).first().click();
  const d = page.getByTestId('payout-import');
  await d.getByTestId('payout-file').setInputFiles(fixture(FEB));
  await expect(d.getByTestId('payout-import-duplicate')).toContainText('This file was already imported');
  await expect(d.getByTestId('payout-import-run')).toBeDisabled();

  await d.getByTestId('payout-file').setInputFiles({ name: 'inventory.csv', mimeType: 'text/csv', buffer: Buffer.from('Item Name,SKU,Qty\nMug,M1,2') });
  await expect(d.getByTestId('payout-import-error')).toContainText('StockPilot doesn’t recognise this file');
  await expect(d.getByTestId('payout-import-error')).toContainText('Columns in this file: Item Name, SKU, Qty');
  await expect(d.getByTestId('payout-import-run')).toBeDisabled();

  const broken = 'Transaction creation date,Type,Net amount\n2026-01-02,Order,abc';
  await d.getByTestId('payout-file').setInputFiles({ name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from(broken) });
  await expect(d.getByTestId('payout-import-error')).toContainText('1 row couldn’t be read, so nothing will be imported');
  await expect(d.getByTestId('payout-import-error')).toContainText('Line 2: "Net amount" “abc” isn’t an amount.');
  await expect(d.getByTestId('payout-import-run')).toBeDisabled();
});

// SP-026 (QA, 2026-12-25): with only an imported payout report, "Erase all data" was disabled.
test('Erase all data works when only imported payouts are stored, and says what it deletes', async ({ page }) => {
  await onboard(page, 'Reseller');
  await importReport(page, PAYOUTS);
  await nav(page, 'Settings');
  const erase = page.getByRole('button', { name: 'Erase all data' });
  await expect(erase).toBeEnabled();
  await erase.click();
  const confirm = page.getByTestId('confirm-dialog');
  await expect(confirm).toContainText('This deletes 1 imported report, 4 payouts');
  await expect(confirm).toContainText('and all photos from this device');
  await confirm.getByRole('textbox').fill('DELETE');
  await confirm.getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'All data erased.' })).toBeVisible();
  await expect(erase).toBeDisabled();
  await page.goto('./#/sales/payouts');
  await expect(page.getByRole('main')).not.toContainText('Feb 2, 2026');
});

test('reconciliation data survives backup and restore', async ({ page }) => {
  await setUpSeller(page, RECORDED.slice(0, 2));
  await importReport(page, FEB);
  await importReport(page, PAYOUTS);
  await nav(page, 'Settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file.data.marketplace.transactions).toHaveLength(10);
  expect(file.data.sales[0].orderNumber).toBe('11-00001-00001');

  await page.getByRole('button', { name: 'Erase all data' }).click();
  const confirm = page.getByTestId('confirm-dialog');
  await confirm.getByRole('textbox').fill('DELETE');
  await confirm.getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('button', { name: 'Restore from backup' }).click();
  const dialog = page.getByTestId('restore-dialog');
  await dialog.getByTestId('restore-file').setInputFiles(await download.path());
  await dialog.getByRole('button', { name: 'Replace my data' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('./#/sales/payouts');
  await payoutLink(page, 'Feb 2, 2026').click();
  await expect(page.getByTestId('payout-status')).toContainText('Reconciled');
});

test('no accessibility violations on the payout screens', async ({ page }) => {
  const check = async (where: string) => {
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).exclude('.animate-toast-in').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${where}: ${v.id} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  };
  await setUpSeller(page, RECORDED.slice(0, 3));
  await page.goto('./#/sales/payouts');
  await check('empty dashboard');
  await importReport(page, FEB);
  await importReport(page, PAYOUTS);
  await check('dashboard');
  await payoutLink(page, 'Feb 9, 2026').click();
  await check('payout detail');
});
