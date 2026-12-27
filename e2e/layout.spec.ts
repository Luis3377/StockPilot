// Layout checks from the post-deploy QA (2026-12-25): dialog spacing (SP-027).

import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';
import { addItem, nav, onboard, recordSale } from './helpers';

// SP-027: the dialog footer's bottom padding was overridden by the safe-area class (0 on computers),
// so the buttons touched the bottom edge.
test('dialog buttons have room below them; the phone tab bar keeps its safe-area padding', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Lamp', quantity: 2, cost: '10' });
  await nav(page, 'Inventory');
  await page
    .getByRole('button', { name: /^Add (item|your first item)$/ })
    .first()
    .click();
  const dialog = page.getByTestId('item-form');
  await expect(dialog).toBeVisible();
  const gap = await dialog.evaluate((el) => {
    const panel = el.closest('[role="dialog"]') ?? el;
    const buttons = [...panel.querySelectorAll('button')].filter((b) => /Add item|Cancel/.test(b.textContent ?? ''));
    const lowest = Math.max(...buttons.map((b) => b.getBoundingClientRect().bottom));
    const footer = buttons[0].closest('.border-t') as HTMLElement;
    return {
      below: Math.round(panel.getBoundingClientRect().bottom - lowest),
      padding: parseFloat(getComputedStyle(footer).paddingBottom),
    };
  });
  expect(gap.padding).toBeGreaterThanOrEqual(12);
  expect(gap.below).toBeGreaterThanOrEqual(12);
});

test('the phone tab bar still pads for the home indicator only', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The tab bar is shown on phones.');
  await onboard(page, 'Reseller');
  const nav = page.locator('nav.fixed');
  await expect(nav).toBeVisible();
  // No home indicator in the emulator: the safe-area inset is 0, so is the padding (unchanged).
  expect(await nav.evaluate((el) => getComputedStyle(el).paddingBottom)).toBe('0px');
});

// SP-023: Esc, ✕ and Cancel closed a filled-in form at once and the typing was lost.
test.describe('unfinished forms ask before closing (SP-023)', () => {
  test('Add item: Esc asks; Keep editing keeps the typing; Discard closes', async ({ page }) => {
    await onboard(page, 'Reseller');
    await nav(page, 'Inventory');
    const open = () =>
      page
        .getByRole('button', { name: /^Add (item|your first item)$/ })
        .first()
        .click();
    await open();
    const dialog = page.getByTestId('item-form');
    await dialog.getByLabel('Item name').fill('Brass lamp');
    await page.keyboard.press('Escape');
    const ask = page.getByRole('alertdialog', {
      name: 'Discard what you’ve typed?',
    });
    await expect(ask).toBeVisible();
    await expect(ask.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    // Esc on the question means "keep editing".
    await page.keyboard.press('Escape');
    await expect(ask).toBeHidden();
    await expect(dialog.getByLabel('Item name')).toHaveValue('Brass lamp');
    await expect(dialog.getByLabel('Item name')).toBeFocused();
    // The close button asks too.
    await dialog.getByRole('button', { name: 'Close' }).click();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog.getByLabel('Item name')).toHaveValue('Brass lamp');
    // And Cancel.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('inventory-item')).toHaveCount(0);
    // Opened again, the form is empty and closes at once while untouched.
    await open();
    await expect(dialog.getByLabel('Item name')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(ask).toBeHidden();
    await expect(page.getByRole('button', { name: /^Add (item|your first item)$/ }).first()).toBeFocused();
  });

  test('Add bulk lot and Record sale ask before losing typing', async ({ page }) => {
    await onboard(page, 'Reseller');
    await addItem(page, { name: 'Lamp', quantity: 2, cost: '10' });
    await nav(page, 'Inventory');
    await page.getByRole('button', { name: 'Add bulk lot' }).first().click();
    const lot = page.getByTestId('lot-dialog');
    await lot.getByLabel('Lot name').fill('Estate box');
    await page.keyboard.press('Escape');
    const ask = page.getByRole('alertdialog', {
      name: 'Discard what you’ve typed?',
    });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(lot).toBeHidden();

    await nav(page, 'Sales & Profit');
    await page
      .getByRole('button', { name: /^Record (sale|your first sale)$/ })
      .first()
      .click();
    const sale = page.getByTestId('sale-form');
    await sale.getByLabel('Sale price').fill('25');
    await sale.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(sale.getByLabel('Sale price')).toHaveValue('25');
  });

  // RC2 retest: typing and then deleting it all still asked "Discard what you’ve typed?".
  test('a form put back as it was closes without asking; a change made with + still asks', async ({ page }) => {
    await onboard(page, 'Reseller');
    await nav(page, 'Inventory');
    const open = () => page.getByRole('button', { name: /^Add (item|your first item)$/ }).first().click();
    const ask = page.getByRole('alertdialog', { name: 'Discard what you’ve typed?' });
    const dialog = page.getByTestId('item-form');
    await open();
    const name = dialog.getByLabel('Item name');
    await name.pressSequentially('Lamp');
    await name.fill('');
    const qty = dialog.getByRole('textbox', { name: 'Quantity', exact: true });
    const before = await qty.inputValue();
    await qty.fill('7');
    await qty.fill(before);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(ask).toBeHidden();

    // The quantity's + button changes the form without typing: that still counts.
    await open();
    await dialog.getByRole('button', { name: 'Increase' }).first().click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toBeHidden();
  });
});

// SP-024: at 320–340 px the beta build scrolled sideways (Count Check in every mode, any page in
// Small business), and the Learning Center button covered the Beta label up to 375 px. The old
// 320 px sweep ran the standard build (no Beta label) in one mode. This one runs the real beta build
// in all three modes at the phone widths we support.
const BETA = `http://localhost:${BETA_PORT}/`;
// 360 px is a common Android width, between the QA widths.
const WIDTHS = [320, 340, 360, 375, 390, 430];
const SCREENS = [
  '',
  'inventory',
  'ask',
  'inventory/lots',
  'inventory/bids',
  'count',
  'sales',
  'sales/close',
  'sales/year-end',
  'sales/planning',
  'sales/payouts',
  'insights',
  'insights/sourcing',
  'settings',
  'learn',
];

/** Boxes of the phone header's parts, and how wide the page is. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('header')!;
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    return {
      scroll: document.documentElement.scrollWidth,
      width: document.documentElement.clientWidth, // innerWidth grows with a too-wide page on phones
      header: box(header)!,
      logo: box(header.querySelector('img')),
      name: box([...header.querySelectorAll('span')].find((s) => s.textContent === 'StockPilot') ?? null),
      nameCut: (() => {
        const n = [...header.querySelectorAll('span')].find((s) => s.textContent === 'StockPilot') as HTMLElement | undefined;
        return n ? n.clientWidth > 1 && n.scrollWidth > n.clientWidth : false;
      })(),
      beta: box(header.querySelector('[data-testid="beta-badge"]')),
      learn: box(header.querySelector('[data-tour="learn-link"]')),
      mode: box(header.querySelector('[data-testid="mode-switcher"]')),
      // Buttons whose words run out of them (the page can be the right width while a label spills
      // into its neighbour: "Everything" on Count Check at 320 px). Scroll areas are left out.
      spilled: [...document.querySelectorAll<HTMLElement>('button')]
        .filter((b) => b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1 && !b.closest('[role="region"][tabindex]'))
        .map((b) => `"${(b.textContent ?? '').trim().slice(0, 40)}" needs ${b.scrollWidth}px, has ${b.clientWidth}px`),
    };
  });
}

type Box = { left: number; right: number; top: number; bottom: number };
const overlaps = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

test.describe('beta build on narrow phones (SP-024)', () => {
  test.use({ baseURL: BETA });
  for (const mode of ['Reseller', 'Collector', 'Small business'] as const) {
    test(`beta build, ${mode}: no sideways scrolling and a clear header at 320–430 px (SP-024)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'Phone widths; one run is enough.');
      test.setTimeout(180_000);
      await onboard(page, mode);
      // One item, so Count Check shows its start card (with "What to count") instead of an empty state.
      await addItem(page, { name: 'Brass lamp', quantity: 2, cost: '10' });
      const problems: string[] = [];
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 740 });
        for (const screen of SCREENS) {
          await page.goto(`${BETA}#/${screen}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          if (screen === 'count') await expect(page.getByRole('button', { name: /^Start counting/ })).toBeVisible();
          const m = await measure(page);
          const where = `${width}px #/${screen}`;
          if (m.scroll > m.width) problems.push(`${where}: page is ${m.scroll}px wide`);
          for (const b of m.spilled) problems.push(`${where}: text runs out of button ${b}`);
          if (screen !== '') continue; // the header is the same on every screen
          if (!m.beta) problems.push(`${where}: no Beta label`);
          // Below 360 px the name gives way to the icon and Beta label; from 360 px it's shown whole.
          if (m.nameCut || (width >= 360 && (m.name?.right ?? 0) - (m.name?.left ?? 0) < 40)) problems.push(`${where}: StockPilot is cut off`);
          const parts = {
            logo: m.logo,
            name: m.name,
            beta: m.beta,
            learn: m.learn,
            mode: m.mode,
          };
          const entries = Object.entries(parts) as [string, Box | null][];
          for (const [k, b] of entries) {
            if (!b) continue;
            if (b.left < m.header.left - 0.5 || b.right > m.header.right + 0.5) problems.push(`${where}: ${k} sticks out of the header`);
          }
          for (let i = 0; i < entries.length; i++)
            for (let j = i + 1; j < entries.length; j++) {
              const [ka, a] = entries[i];
              const [kb, b] = entries[j];
              if (a && b && overlaps(a, b)) problems.push(`${where}: ${ka} overlaps ${kb}`);
            }
        }
      }
      expect(problems).toEqual([]);
    });
  }
});

// QA observation (2026-12-25): a notification from the last action covered the next dialog's
// buttons (on phones the toast sat right over "Record sale").
test('notifications never cover an open dialog’s buttons', async ({ page }) => {
  await onboard(page, 'Reseller');
  await addItem(page, { name: 'Lamp', quantity: 3, cost: '10' });
  await nav(page, 'Sales & Profit');
  const sale = page.getByTestId('sale-form');
  for (const price of ['25', '30']) {
    await page.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
    await recordSale(page, { item: 'Lamp', price });
    await expect(sale).toBeHidden();
  }
  // The "sale recorded" toast is still showing when the next form opens.
  await page.getByRole('button', { name: /^Record (sale|your first sale)$/ }).first().click();
  await expect(sale).toBeVisible();
  await expect(page.getByTestId('toast').first()).toBeVisible();
  const covered = await page.evaluate(() => {
    const toasts = [...document.querySelectorAll('[data-testid="toast"]')].map((t) => t.getBoundingClientRect());
    const buttons = [...document.querySelectorAll('[role="dialog"] button')].filter((b) => (b as HTMLElement).offsetParent !== null);
    return buttons
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return toasts.some((t) => t.left < r.right && r.left < t.right && t.top < r.bottom && r.top < t.bottom);
      })
      .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim());
  });
  expect(covered).toEqual([]);
  // And the form's buttons work straight away.
  await recordSale(page, { item: 'Lamp', price: '35' });
  await expect(sale).toBeHidden();
});
