import { expect, type Locator, type Page } from '@playwright/test';

export type Mode = 'Reseller' | 'Collector' | 'Small business';

export function isMobile(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1000) < 1024;
}

/** Completes onboarding with a fresh, empty dataset (or demo data). */
export async function onboard(page: Page, mode: Mode = 'Reseller', demo = false) {
  await page.goto('./');
  await page.getByRole('radio', { name: new RegExp(`^${mode} Mode`) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: demo ? /Explore with demo data/ : /Start with my own inventory/ }).click();
  await dismissWelcome(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (demo) await expect(page.getByTestId('demo-banner')).toBeVisible();
}

/** New users see the Learning Center welcome once; most tests choose "Explore on my own". */
export async function dismissWelcome(page: Page) {
  await expect(page.getByTestId('tour-welcome')).toBeVisible();
  await page.getByTestId('tour-welcome-skip').click();
  await expect(page.getByTestId('tour-welcome')).toBeHidden();
}

/** Clicks a main navigation entry (sidebar on desktop, bottom tabs on phones). */
export async function nav(page: Page, label: string) {
  const short: Record<string, string> = {
    'Ask StockPilot': 'Ask',
    'Sales & Profit': 'Sales',
    'Smart Insights': 'Insights',
    'Count Check': 'Count',
  };
  const name = isMobile(page) ? (short[label] ?? label) : label;
  if (isMobile(page) && ['Settings', 'Insights', 'Count'].includes(name)) {
    const more = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: /^More/ });
    if (await more.isVisible() && await more.getAttribute('aria-expanded') !== 'true') await more.click();
  }
  // Links may carry an alert-count badge ("Smart Insights 4 alerts").
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${escaped}( \\d+ alerts?)?$`) }).click();
}

export interface NewItem {
  name: string;
  quantity?: number;
  cost?: string;
  asking?: string;
  category?: string;
  sku?: string;
  location?: string;
  lowStockAt?: number;
  photo?: Buffer;
}

/** A solid-color PNG made in the page's own canvas, for photo upload tests. */
export async function solidPng(page: Page, color: string): Promise<Buffer> {
  const dataUrl = await page.evaluate((c) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png');
  }, color);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

/** WCAG contrast ratio between two computed CSS colors ("rgb(…)" / "rgba(…)"). */
export function contrastRatio(fg: string, bg: string): number {
  const lum = (css: string) => {
    const [r, g, b] = css.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

export async function addItem(page: Page, item: NewItem) {
  await page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
  const dialog = page.getByTestId('item-form');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Item name').fill(item.name);
  await dialog.getByRole('textbox', { name: 'Quantity', exact: true }).fill(String(item.quantity ?? 1));
  await dialog.getByLabel('Cost per item').fill(item.cost ?? '10');
  if (item.asking !== undefined) await dialog.getByLabel(/Asking price|Selling price/).fill(item.asking);
  if (item.category) await dialog.getByLabel('Category').fill(item.category);
  if (item.photo) {
    await dialog.getByTestId('photo-input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: item.photo });
    await expect(dialog.getByText('Cover')).toBeVisible();
  }
  if (item.lowStockAt !== undefined) {
    const field = dialog.getByRole('textbox', { name: 'Low-stock alert at' });
    if (!(await field.isVisible())) await dialog.getByRole('button', { name: /More details/ }).click();
    await field.fill(String(item.lowStockAt));
  }
  if (item.sku || item.location) {
    await dialog.getByRole('button', { name: /More details/ }).click();
    if (item.sku) await dialog.getByLabel('SKU / ID').fill(item.sku);
    if (item.location) await dialog.getByLabel('Storage location').fill(item.location);
  }
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeHidden();
}

export async function recordSale(page: Page, s: { item: string; quantity?: number; price: string; fees?: string; shipping?: string; other?: string; platform?: string }) {
  const dialog = page.getByTestId('sale-form');
  await expect(dialog).toBeVisible();
  const select = dialog.getByLabel('Item sold');
  const value = await select.locator('option', { hasText: s.item }).first().getAttribute('value');
  await select.selectOption(value!);
  await dialog.getByLabel('Quantity sold').fill(String(s.quantity ?? 1));
  await dialog.getByLabel('Sale price').fill(s.price);
  if (s.platform) await dialog.getByLabel('Where did it sell?').fill(s.platform);
  if (s.fees) await dialog.getByLabel('Marketplace fees').fill(s.fees);
  if (s.shipping) await dialog.getByLabel('Shipping you paid').fill(s.shipping);
  if (s.other) await dialog.getByLabel('Other expenses').fill(s.other);
  await dialog.getByRole('button', { name: /Record sale|Save changes/ }).click();
}

export async function openItem(page: Page, name: string) {
  await nav(page, 'Inventory');
  await page.getByTestId('inventory-item').filter({ hasText: name }).first().click();
  await expect(page.getByTestId('item-title')).toHaveText(name);
}

/**
 * The page fits the screen. Measured against the layout width (clientWidth), not innerWidth: on a
 * phone, Chrome zooms out to fit a too-wide page, so innerWidth grows with it and hid SP-024.
 */
export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'page should not scroll sideways').toBeLessThanOrEqual(1);
}

/** Waits until the app has finished saving to on-device storage (e.g. before a reload). */
export async function saved(page: Page) {
  await expect(page.locator('html')).not.toHaveAttribute('data-saving');
}

/** Reloads only after pending saves have landed, like a person who waits a moment. */
export async function reloadWhenSaved(page: Page) {
  await saved(page);
  await page.reload();
}

/**
 * Cancels a form that has typing in it. Since SP-023 the dialog asks "Discard what you’ve typed?"
 * first; this checks that it does, discards, and checks the form closed.
 */
export async function cancelAndDiscard(page: Page, dialog: Locator) {
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  const ask = page.getByRole('alertdialog', { name: 'Discard what you’ve typed?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(dialog).toBeHidden();
}
