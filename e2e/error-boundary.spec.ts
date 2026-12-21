// Error screens (SP-008): a screen, form or lesson that fails to render shows a message in its
// place instead of blanking the app, and nothing saved is lost.
//
// Uses the test build on port 4175 (`.env.scantest` sets VITE_E2E_HOOKS=1), where setting
// `window.__stockpilotCrash` to an area makes that area throw on its next render. Normal builds
// compile the hook away (checked at the end).

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { addItem, nav, onboard, reloadWhenSaved } from './helpers';
import { lessonRow, openLearn } from './tourHelpers';

const TEST_BUILD = 'http://localhost:4175/';
test.use({ baseURL: TEST_BUILD });

const crash = (page: Page, area: 'app' | 'screen' | 'dialog' | 'lesson' | null) =>
  page.evaluate((a) => {
    (window as { __stockpilotCrash?: string | null }).__stockpilotCrash = a;
  }, area);

test.beforeEach(async ({ page }) => {
  // The test build has the AI scanner switched on; it must never reach a network.
  await page.route('http://scan.test/**', (r) => r.abort());
  await onboard(page);
  await addItem(page, { name: 'Brass lamp', quantity: 1, cost: '12', asking: '40' });
});

test('a screen that fails shows an error in its place; the menus keep working and Try again recovers it', async ({ page }) => {
  await crash(page, 'screen');
  await nav(page, 'Inventory');
  const err = page.getByTestId('screen-error');
  await expect(err.getByRole('heading', { level: 1, name: 'This screen ran into a problem' })).toBeVisible();
  await expect(err).toContainText('Records you’ve already saved are still stored in this browser.');
  await err.getByText('Technical details for a bug report').click();
  await expect(err.getByTestId('error-details')).toHaveText('Error: Test crash (screen)');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  // Try again, once the problem has gone: the screen comes back.
  await crash(page, null);
  await err.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inventory' })).toBeVisible();
  await expect(page.getByText('Brass lamp').first()).toBeVisible();

  // Moving to another screen also clears the error.
  await crash(page, 'screen');
  await nav(page, 'Sales & Profit');
  await expect(page.getByTestId('screen-error')).toBeVisible();
  await crash(page, null);
  await nav(page, 'Count Check');
  await expect(page.getByTestId('screen-error')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Count Check' })).toBeVisible();

  // The record saved before the error is still there after a reload.
  await reloadWhenSaved(page);
  await nav(page, 'Inventory');
  await expect(page.getByText('Brass lamp').first()).toBeVisible();
});

test('a form that fails shows a message instead; closing it leaves the app working', async ({ page }) => {
  await nav(page, 'Inventory');
  await crash(page, 'dialog');
  await page.getByRole('button', { name: 'Add item' }).first().click();
  const dlg = page.getByTestId('form-error');
  await expect(dlg.getByRole('heading', { name: 'This form ran into a problem' })).toBeVisible();
  await expect(dlg).toContainText('nothing was saved from it');
  await crash(page, null);
  await dlg.getByText('Close', { exact: true }).click(); // the footer button (the X is also "Close")
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Inventory' })).toBeVisible();
  // The form works again.
  await page.getByRole('button', { name: 'Add item' }).first().click();
  await expect(page.getByTestId('item-form')).toBeVisible();
});

test('a lesson that fails can be paused, which leaves Practice Mode and returns to your own records', async ({ page }) => {
  await crash(page, 'lesson');
  await openLearn(page);
  await lessonRow(page, 'practice-add-item').getByTestId('learn-start').click();
  const err = page.getByTestId('lesson-error');
  await expect(err).toContainText('This lesson ran into a problem');
  await expect(page.getByTestId('practice-banner')).toBeVisible();
  await crash(page, null);
  await err.getByRole('button', { name: 'Pause the lesson' }).click();
  await expect(err).toBeHidden();
  await expect(page.getByTestId('practice-banner')).toBeHidden();
  await expect(page.getByTestId('tour-popover')).toBeHidden();
  await nav(page, 'Inventory');
  await expect(page.getByText('Brass lamp').first()).toBeVisible();
});

test('if the whole app fails, a full-page message offers a reload, and reloading recovers', async ({ page }) => {
  await nav(page, 'Settings');
  await crash(page, 'app');
  await page.getByRole('radio', { name: 'Dark' }).click(); // a settings change re-renders the app
  const err = page.getByTestId('app-error');
  await expect(err.getByRole('heading', { level: 1, name: 'StockPilot ran into a problem' })).toBeVisible();
  await expect(err).toContainText('Records you’ve already saved are still stored in this browser.');
  // Even with the app down, the records can be saved to a backup file.
  const download = page.waitForEvent('download');
  await err.getByTestId('emergency-backup').click();
  const backup = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(backup.format).toBe('stockpilot-backup');
  expect(backup.data.items.map((i: { name: string }) => i.name)).toEqual(['Brass lamp']);
  await expect(err.getByRole('status').filter({ hasText: 'Backup downloaded' })).toBeVisible();
  await expect(err.getByTestId('copy-diagnostics')).toBeVisible();
  await err.getByRole('button', { name: 'Reload StockPilot' }).click(); // the reload clears the test flag
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await nav(page, 'Inventory');
  await expect(page.getByText('Brass lamp').first()).toBeVisible();
});

test.describe('standard build', () => {
  test.use({ baseURL: 'http://localhost:4174/' });

  test('a screen whose file can’t be fetched (e.g. after an update) offers a reload', async ({ page }) => {
    // Screens load on first visit (SP-005). An old tab after a new deploy, or a dropped connection,
    // can't fetch one: say so, and offer the reload that fixes it.
    await page.route(/\/assets\/CountCheckPage-[^/]+\.js$/, (r) => r.abort());
    await nav(page, 'Count Check');
    const err = page.getByTestId('screen-error');
    await expect(err.getByRole('heading', { level: 1, name: 'This screen couldn’t be loaded' })).toBeVisible();
    await expect(err).toContainText('Records you’ve already saved are still stored in this browser.');
    await page.unroute(/\/assets\/CountCheckPage-[^/]+\.js$/);
    await err.getByRole('button', { name: 'Reload StockPilot' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Count Check' })).toBeVisible();
  });

  test('has no test hook: setting the crash flag does nothing', async ({ page }) => {
    await crash(page, 'screen');
    await nav(page, 'Inventory');
    await expect(page.getByRole('heading', { level: 1, name: 'Inventory' })).toBeVisible();
    await expect(page.getByTestId('screen-error')).toBeHidden();
  });
});
