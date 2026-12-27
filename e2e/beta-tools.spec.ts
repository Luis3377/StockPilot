// Beta tools: "a new version is available", the warning when two versions are open in two tabs,
// Copy diagnostics (never record contents), backups checked on download and on restore, "Check a
// backup file", and the private beta build itself (label, feedback link, no AI).

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { addItem, nav, onboard, reloadWhenSaved, saved } from './helpers';
import { sampleBusinessBackup } from './fixtures/sampleBusiness';
import { BETA_FEEDBACK_URL, BETA_PORT } from '../playwright.config';

const AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const toast = (page: Page, text: string | RegExp) => page.getByTestId('toast').filter({ hasText: text });

/** Posts a message as another open StockPilot tab would. */
const fromOtherTab = (page: Page, message: Record<string, unknown>) =>
  page.evaluate((m) => new BroadcastChannel('stockpilot-sync').postMessage(m), message);

test.describe('new version available', () => {
  test('a newer deployed version offers a reload; "Later" hides it', async ({ page }) => {
    await page.route(/\/version\.json/, (r) =>
      r.fulfill({ contentType: 'application/json', body: JSON.stringify({ app: 'StockPilot', version: '0.1.0', build: 'a-newer-build', builtAt: '2099-01-01T00:00:00.000Z' }) }),
    );
    await onboard(page);
    const banner = page.getByTestId('update-banner');
    await expect(banner).toHaveText(/A new version of StockPilot is available\. Reload to use it\./);
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="update-banner"]').withTags(AA).analyze();
    expect(violations).toEqual([]);
    await banner.getByRole('button', { name: 'Later' }).click();
    await expect(banner).toHaveCount(0);
  });

  test('the site serves this build’s version file, so an up-to-date copy shows nothing', async ({ page }) => {
    const check = page.waitForResponse(/\/version\.json/);
    await onboard(page);
    const res = await check;
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ app: 'StockPilot', version: expect.any(String), build: expect.any(String) });
    await nav(page, 'Settings');
    await expect(page.getByTestId('app-version')).toContainText(`(build ${body.build})`);
    await expect(page.getByTestId('update-banner')).toHaveCount(0);
  });
});

test.describe('two versions open in two tabs', () => {
  test('an older version in another tab (it sends no version) triggers a warning', async ({ page }) => {
    await onboard(page);
    await fromOtherTab(page, { from: 'old-tab', kind: 'data' });
    await expect(page.getByTestId('other-version-warning')).toContainText('An older version of StockPilot is open in another tab.');
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="other-version-warning"]').withTags(AA).analyze();
    expect(violations).toEqual([]);
  });

  test('a newer version in another tab offers a reload', async ({ page }) => {
    await onboard(page);
    await fromOtherTab(page, { from: 'new-tab', kind: 'hello', build: 'zzz-newer', builtAt: '2099-01-01T00:00:00.000Z' });
    await expect(page.getByTestId('update-banner')).toHaveText(/A newer version of StockPilot is open in another tab\. Reload to use it\./);
    await expect(page.getByTestId('update-banner').getByRole('button', { name: 'Later' })).toHaveCount(0);
  });

  test('two tabs of the same version say hello and stay quiet', async ({ page, context }) => {
    await onboard(page);
    await page.evaluate(() => {
      const seen: unknown[] = [];
      (window as { __seen?: unknown[] }).__seen = seen;
      new BroadcastChannel('stockpilot-sync').onmessage = (e) => seen.push(e.data);
    });
    const second = await context.newPage();
    await second.goto('./');
    await expect(second.getByRole('heading', { level: 1 })).toBeVisible();
    // The second tab announced itself with its version, and the first answered.
    await expect.poll(() => page.evaluate(() => ((window as { __seen?: { kind: string }[] }).__seen ?? []).map((m) => m.kind))).toEqual(expect.arrayContaining(['hello', 'here']));
    for (const p of [page, second]) {
      await expect(p.getByTestId('other-version-warning')).toHaveCount(0);
      await expect(p.getByTestId('update-banner')).toHaveCount(0);
    }
  });
});

test('Copy diagnostics shows exactly what is copied, and it holds no record contents', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onboard(page);
  await addItem(page, { name: 'Secret brass lamp', quantity: 1, cost: '12.34', asking: '56.78' });
  await nav(page, 'Settings');
  const box = page.getByTestId('copy-diagnostics');
  await box.getByRole('button', { name: 'See what’s included' }).click();
  const preview = box.getByTestId('diagnostics-text');
  await expect(preview).toHaveValue(/Record counts: items 1, sales 0/);
  await expect(preview).toHaveValue(/App: version \S+, build \S+/);
  await expect(preview).not.toHaveValue(/Secret|brass|12\.34|56\.78/);
  await box.getByRole('button', { name: 'Copy diagnostics' }).click();
  await expect(box.getByRole('status')).toHaveText('Copied. Paste it into your feedback or bug report.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('StockPilot diagnostics');
  expect(copied).toContain('Record counts: items 1');
  expect(copied).not.toMatch(/Secret|brass|12\.34|56\.78/);
});

test.describe('backups are checked', () => {
  async function restoreSample(page: Page) {
    await page.goto('./');
    await page.getByTestId('onboarding-restore').getByRole('button', { name: 'Restore a backup' }).click();
    const dialog = page.getByTestId('restore-dialog');
    await dialog.getByTestId('restore-file').setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sampleBusinessBackup(undefined, 'reseller'))) });
    await expect(dialog.getByTestId('backup-complete')).toHaveText('Every record and photo in this file can be restored.');
    await dialog.getByRole('button', { name: 'Replace my data' }).click();
    await expect(toast(page, /^Restored and checked: \d+ items and \d+ sales\./)).toBeVisible();
  }

  test('a full business backup is checked on download, and "Check a backup file" reads one without changing anything', async ({ page }) => {
    await restoreSample(page);
    await nav(page, 'Settings');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const file = await (await download).path();
    await expect(toast(page, /^Backup downloaded and checked: \d+ items, \d+ sales, 0 photos\./)).toBeVisible();
    await expect(page.getByTestId('last-backup')).toContainText('up to date');

    await page.getByRole('button', { name: 'Check a backup file' }).click();
    const dlg = page.getByTestId('check-backup-dialog');
    await expect(dlg.getByRole('heading', { name: 'Check a backup file' })).toBeVisible();
    await dlg.getByTestId('restore-file').setInputFiles(file);
    await expect(dlg.getByTestId('backup-complete')).toHaveText('Every record and photo in this file can be restored.');
    await expect(dlg.getByRole('button', { name: 'Replace my data' })).toHaveCount(0);

    // A damaged file: what can't be restored is listed before anything happens.
    const broken = JSON.parse(readFileSync(file, 'utf8'));
    broken.data.snapshots = [{ date: 'not a date', value: 1 }, ...broken.data.snapshots];
    broken.data.items[0].photoIds = ['missing-photo'];
    await dlg.getByTestId('restore-file').setInputFiles({ name: 'damaged.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
    const problems = dlg.getByTestId('backup-problems');
    await expect(problems).toContainText('1 value snapshot in the file is damaged and can’t be restored');
    await expect(problems).toContainText('1 photo is missing from the file');
    await dlg.getByRole('button', { name: 'Done' }).click();
    await expect(dlg).toHaveCount(0);
  });
});

test.describe('beta build', () => {
  test.use({ baseURL: `http://localhost:${BETA_PORT}/` });

  test('is labeled Beta, links to the feedback form, and has no AI scanner', async ({ page }) => {
    await page.goto('./');
    const note = page.getByTestId('onboarding-beta-note');
    await expect(note).toContainText('This beta site keeps its own records, separate from the main StockPilot site');
    await expect(note).toContainText('Settings → Feedback & problems');
    const { violations } = await new AxeBuilder({ page }).withTags(AA).analyze();
    expect(violations).toEqual([]);
    await onboard(page);
    await expect(page.getByTestId('beta-badge').filter({ visible: true })).toHaveText('Beta');
    await nav(page, 'Settings');
    await expect(page.getByTestId('app-version')).toContainText('Private beta');
    await expect(page.getByText(
      'No AI model is used for insights, and your records never leave this device. ' +
      'Ask StockPilot uses local rules too. If you dictate, your browser or keyboard may send what you say to its provider.',
    )).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Feedback & problems' })).toBeVisible();
    const link = page.getByTestId('feedback-link');
    await expect(link).toHaveAttribute('href', BETA_FEEDBACK_URL);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(page.getByTestId('scanner-settings')).toHaveCount(0);
  });
});

test('the production build has no Beta label and no feedback link', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('onboarding-beta-note')).toHaveCount(0);
  await onboard(page);
  await nav(page, 'Settings');
  await expect(page.getByTestId('beta-badge')).toHaveCount(0);
  await expect(page.getByTestId('app-version')).toContainText('Early version');
  await expect(page.locator('main')).not.toContainText(/prototype/i);
  await expect(page.getByTestId('feedback-link')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Reporting a problem' })).toBeVisible();
});

test('when a change can’t be saved (device full), "Save again" stores it once there’s room', async ({ page }) => {
  await onboard(page);
  await addItem(page, { name: 'Oak stool', quantity: 1, cost: '8', asking: '30' });
  await saved(page);
  // Make every write fail, as a full device does.
  await page.evaluate(() => {
    const w = window as unknown as { __put: typeof IDBObjectStore.prototype.put };
    w.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  await addItem(page, { name: 'Pine shelf', quantity: 1, cost: '5', asking: '20' });
  const bar = page.getByTestId('save-error');
  await expect(bar).toContainText('Your latest change couldn’t be saved (The quota has been exceeded.)');
  await expect(bar).toContainText('don’t close this tab');
  // Room again: save what's on screen.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = (window as unknown as { __put: typeof IDBObjectStore.prototype.put }).__put;
  });
  await bar.getByRole('button', { name: 'Save again' }).click();
  await expect(toast(page, 'Saved. Everything on screen is stored again.')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await reloadWhenSaved(page);
  await nav(page, 'Inventory');
  await expect(page.getByText('Pine shelf').first()).toBeVisible();
  await expect(page.getByText('Oak stool').first()).toBeVisible();
});
