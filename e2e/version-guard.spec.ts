// Version guard (docs/VERSION_GUARD.md): the database is opened as version 2, so an older
// StockPilot (version 1) and this one can never use it at the same time. A second page on the same
// origin stands in for the other tab. The full two-release check, with the real Oct 2026 build, is
// scripts/version-guard-check/run.sh.

import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { addItem, onboard } from './helpers';

const AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Opens the database at `version` from another page and keeps it open, as another tab would. */
async function otherTabOpens(page: Page, version: number, seed = false): Promise<void> {
  await page.goto('./icon.svg'); // any file on the same origin
  await page.evaluate(
    ([version, seed]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('stockpilot', version);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
          if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          (window as unknown as { held: IDBDatabase }).held = open.result; // like an old tab, it never lets go
          if (!seed) return resolve();
          // Records as the Oct 2026 release saves them: six kinds, nothing newer.
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({ onboarded: true, mode: 'reseller' }, 'settings');
          tx.objectStore('kv').put(
            {
              schemaVersion: 1,
              items: [{ id: 'old-1', name: 'Saved by the old version', sku: '', category: '', quantity: 1, unitCost: 5, askingPrice: null, condition: '', location: '', notes: '', photoIds: [], createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z' }],
              sales: [],
              adjustments: [],
              countDraft: null,
              countHistory: [],
              snapshots: [],
            },
            'data:real',
          );
          tx.oncomplete = () => resolve();
        };
      }),
    [version, seed] as const,
  );
}

test('an older StockPilot still open in another tab: this one waits, then opens by itself with its records', async ({ page, context }) => {
  const oldTab = await context.newPage();
  await otherTabOpens(oldTab, 1, true);

  await page.goto('./');
  const waiting = page.getByTestId('waiting-for-old-tab');
  await expect(waiting.getByRole('heading', { level: 1, name: 'Close your other StockPilot tabs' })).toBeVisible();
  await expect(waiting).toContainText('Your records are safe: nothing has been changed.');
  expect((await new AxeBuilder({ page }).withTags(AA).analyze()).violations).toEqual([]);

  await oldTab.close();
  await expect(waiting).toHaveCount(0);
  await page.goto('./#/inventory');
  await expect(page.getByText('Saved by the old version').first()).toBeVisible();
});

test('a newer StockPilot opens in another tab: this one stops using the records and asks for a reload', async ({ page, context }) => {
  await onboard(page);
  await addItem(page, { name: 'Lamp', quantity: 1, cost: '5' });

  const newerTab = await context.newPage();
  // Version 4: newer than any this build knows (it follows 3 itself, docs/PRICE_PAID_GUARD.md).
  await otherTabOpens(newerTab, 4); // not blocked: this tab lets go at once
  const replaced = page.getByTestId('replaced-by-newer-tab');
  await expect(replaced.getByRole('heading', { level: 1, name: 'StockPilot was updated in another tab' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(AA).analyze()).violations).toEqual([]);
  await newerTab.close();

  // Reloading gets this (older) build again: it refuses records saved by a newer version instead of
  // starting an empty, unsaved session that would look as if everything was gone.
  await replaced.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'StockPilot couldn’t open your data' })).toBeVisible();
  await expect(page.getByText('saved by a newer version of StockPilot')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How will you be using StockPilot?' })).toHaveCount(0);
});
