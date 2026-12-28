// The restore drill: a backup the app made opens in a completely clean browser with every record,
// figure and photo, including bulk lots, eBay payouts and closed months.
//
// Cowork ran this by hand on RC3 (302 items, 2 sales, 1 photo): records, figures and photos came
// back. This covers what that drill didn't: bulk lots, payouts and closed months. A fresh browser
// context stands in for a new phone, another browser or the Home Screen app: its storage is empty.

import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { addDays, todayISO } from '../src/domain/dates';
import { createBackup, type BackupFile } from '../src/data/backup';
import { buildSampleBusiness, closeWholeMonth } from './fixtures/sampleBusiness';
import { addItem, nav, solidPng } from './helpers';

/** The sample business (lots, a bought Max Bid plan, eBay reports with payouts, a count, reserves) with its two oldest finished months closed. */
function richBackup(): BackupFile {
  const today = todayISO();
  const { data, settings } = buildSampleBusiness(today, 'reseller');
  const closed = data.monthlyClose.closes.map((c) => c.month);
  expect(closed).toHaveLength(1);
  // The month after the one the sample closes (about three months ago, so it has ended).
  const [y, m] = closed[0].split('-').map(Number);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  expect(next < today.slice(0, 7)).toBe(true);
  return createBackup('real', settings, closeWholeMonth(data, settings, next, today), []);
}

async function restoreFromWelcome(page: Page, file: { name: string; mimeType: string; buffer: Buffer } | string) {
  await page.goto('./');
  await page.getByTestId('onboarding-restore').getByRole('button', { name: 'Restore a backup' }).click();
  const dialog = page.getByTestId('restore-dialog');
  await dialog.getByTestId('restore-file').setInputFiles(file);
  return dialog;
}

/** What storage holds for your records: the records, with each item's photos as their image data (photo ids are new on restore), and settings. */
async function stored(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ data: unknown; settings: Record<string, unknown> | undefined; photos: { full: unknown; thumb: unknown }[] }>((resolve, reject) => {
        const open = indexedDB.open('stockpilot');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(['kv', 'photos'], 'readonly');
          const kv = tx.objectStore('kv');
          const data = kv.get('data:real');
          const settings = kv.get('settings');
          const photos = tx.objectStore('photos').getAll();
          tx.oncomplete = () => {
            if (!data.result) return resolve({ data: null, settings: settings.result as Record<string, unknown>, photos: [] });
            const byId = new Map((photos.result as { id: string; dataset: string; full: unknown; thumb: unknown }[]).filter((p) => p.dataset === 'real').map((p) => [p.id, p]));
            const d = data.result as { items: { photoIds: string[] }[]; sales: Record<string, unknown>[] };
            // "No sourcing trip" is saved as null on a record made in the app and left out of a
            // backup (only real trip ids are kept); both mean the same, so compare them as one.
            const noTrip = <T extends Record<string, unknown>>({ sessionId, ...rest }: T) => (sessionId == null ? rest : { ...rest, sessionId });
            const items = d.items.map((i) => noTrip({ ...i, photoIds: i.photoIds.map((id) => ({ full: byId.get(id)?.full ?? 'missing', thumb: byId.get(id)?.thumb ?? 'missing' })) }));
            resolve({ data: { ...d, items, sales: d.sales.map(noTrip) }, settings: settings.result as Record<string, unknown>, photos: [...byId.values()].map((p) => ({ full: p.full, thumb: p.thumb })) });
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

/** The visible text of each screen that shows records or figures. */
/**
 * Each screen's text. With `settled`, a screen is read once it shows that text (or after 10 s): a
 * restored browser reads its photos from IndexedDB after the first paint, and shows the item's
 * initial until then, where the original browser still has them in memory.
 */
async function screens(page: Page, b: BackupFile, settled?: Record<string, string>) {
  const d = b.data;
  const lot = d.lots[0];
  const payout = d.marketplace.transactions.find((t) => t.payoutId)!.payoutId!;
  const paths = [
    '/',
    '/inventory',
    '/inventory/lots',
    `/inventory/lots/${lot.id}`,
    `/inventory/lots/${lot.id}/performance`,
    '/sales',
    '/sales/close/history',
    ...d.monthlyClose.closes.map((c) => `/sales/close/${c.month}/report`),
    '/sales/year-end',
    '/sales/planning',
    '/sales/payouts',
    `/sales/payouts/${payout}`,
    '/insights',
    '/insights/sourcing',
  ];
  const out: Record<string, string> = {};
  for (const path of paths) {
    await page.goto(`./#${path}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const main = page.locator('main');
    if (settled) await expect.poll(() => main.innerText(), { timeout: 10_000 }).toBe(settled[path]).catch(() => undefined);
    out[path] = await main.innerText();
  }
  return out;
}

async function freshBrowser(browser: Browser, info: TestInfo) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = info.project.use;
  return browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL: 'http://localhost:4174/' });
}

test('a backup with bulk lots, eBay payouts, closed months and photos restores into a clean browser with every record, figure and photo', async ({ page, browser }, info) => {
  test.setTimeout(180_000);

  // --- This browser: a full business, plus two items with photos added in the app ---------------
  const rich = richBackup();
  expect(rich.data.lots.length).toBeGreaterThanOrEqual(2);
  expect(rich.data.marketplace.payouts.length).toBeGreaterThan(0);
  expect(rich.data.monthlyClose.closes.filter((c) => c.status === 'closed')).toHaveLength(2);
  const welcome = await restoreFromWelcome(page, { name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rich)) });
  await welcome.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await nav(page, 'Inventory');
  await addItem(page, { name: 'Red enamel kettle', quantity: 1, cost: '12', photo: await solidPng(page, '#c44') });
  await addItem(page, { name: 'Blue glass vase', quantity: 2, cost: '7.50', photo: await solidPng(page, '#36c') });

  await nav(page, 'Settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  await expect(page.getByText(/Backup downloaded and checked/)).toBeVisible();
  const file = await download.path();
  const backup = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')) as BackupFile;
  expect(backup.photos).toHaveLength(2);
  const before = await stored(page);
  const shownBefore = await screens(page, backup);

  // --- A completely clean browser: restore from the welcome screen ------------------------------
  const context = await freshBrowser(browser, info);
  const other = await context.newPage();
  const dialog = await restoreFromWelcome(other, file);
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  await expect(dialog).toContainText(n(backup.data.items.length, 'item'));
  await expect(dialog).toContainText(n(backup.data.sales.length, 'sale'));
  await expect(dialog).toContainText('2 photos');
  await dialog.getByRole('button', { name: 'Replace my data' }).click();
  await expect(other.getByRole('heading', { level: 1 })).toBeVisible();

  // Every record, exactly: items, sales, lots, payouts, closed months, the ledger, plans, sources…
  // and each photo's image data on the right item. Settings too, apart from when you last backed up.
  // (Once the restore and the end of the welcome have both been saved.)
  await expect.poll(async () => (await stored(other)).settings?.onboarded, { timeout: 15_000 }).toBe(true);
  const after = await stored(other);
  expect(after.data).toEqual(before.data);
  expect(after.photos).toHaveLength(2);
  const { lastBackupAt: _a, ...settingsAfter } = after.settings!;
  const { lastBackupAt: _b, ...settingsBefore } = before.settings!;
  expect(settingsAfter).toEqual(settingsBefore);

  // Every figure on every screen that shows records: word for word the same.
  const shownAfter = await screens(other, backup, shownBefore);
  for (const path of Object.keys(shownBefore)) expect(shownAfter[path], path).toBe(shownBefore[path]);

  // Closed months stay closed: a sale dated in the oldest one is refused.
  const oldest = [...backup.data.monthlyClose.closes].sort((a, b) => a.month.localeCompare(b.month))[0].month;
  const [y, m] = oldest.split('-').map(Number);
  const lastDay = addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
  await nav(other, 'Sales & Profit');
  await other.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
  const sale = other.getByTestId('sale-form');
  const item = sale.getByLabel('Item sold');
  await item.selectOption((await item.locator('option', { hasText: 'Vintage Levi’s denim jacket' }).first().getAttribute('value'))!);
  await sale.getByLabel('Quantity sold').fill('1');
  await sale.getByLabel('Sale price').fill('40');
  await sale.getByLabel('Sale date').fill(lastDay);
  await sale.getByRole('button', { name: /Record sale/ }).click();
  await expect(other.getByText(/which is closed\./)).toBeVisible();

  // The photos show, in their own colours.
  for (const [name, rgb] of [
    ['Red enamel kettle', [204, 68, 68]],
    ['Blue glass vase', [51, 102, 204]],
  ] as const) {
    await other.goto(`./#/inventory/${backup.data.items.find((i) => i.name === name)!.id}`);
    const img = other.getByRole('main').locator('img').first();
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    const pixel = await img.evaluate((el: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = el.naturalWidth;
      c.height = el.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(el, 0, 0);
      return Array.from(ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data.slice(0, 3));
    });
    for (let i = 0; i < 3; i++) expect(Math.abs(pixel[i] - rgb[i]), `${name} colour`).toBeLessThanOrEqual(8);
  }
  await context.close();

  // The original browser's records are untouched.
  expect((await stored(page)).data).toEqual(before.data);
});
