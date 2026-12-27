import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';
import { addItem, nav, noHorizontalOverflow, onboard, solidPng, type Mode } from './helpers';

const chat = (page: Page) => page.getByTestId('ask');
const words = (page: Page) => chat(page).getByLabel('Message StockPilot');
const button = (page: Page, name: string) => chat(page).getByRole('button', { name, exact: true });

async function open(page: Page, mode: Mode = 'Reseller', demo = false) {
  await onboard(page, mode, demo);
  await nav(page, 'Ask StockPilot');
  await expect(chat(page)).toContainText('doesn’t use AI');
}

async function send(page: Page, message: string) {
  await words(page).fill(message);
  await button(page, 'Send message').click();
  await expect(words(page)).toHaveValue('');
}

test('Ask is excluded from regular navigation and routes', async ({ page }) => {
  await onboard(page);
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Ask/ })).toHaveCount(0);
  await page.goto('./#/ask');
  await expect(page.getByText('That page doesn’t exist')).toBeVisible();
});

test.describe('private beta Ask', () => {
  test.use({ baseURL: 'http://localhost:' + BETA_PORT + '/' });

  test('dictation stays editable, saves once through review and reads the same profit as Overview', async ({ page }) => {
    const external: string[] = [];
    page.on('request', r => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') external.push(r.url()); });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { value: class {
        onresult!: (event: unknown) => void;
        start() { this.onresult({ results: [{ isFinal: true, 0: { transcript: 'five lamps for 120 total' } }] }); }
        abort() {}
      } });
    });
    await open(page);
    await button(page, 'Add a purchase').click();
    await button(page, 'Dictate a message').click();
    await expect(words(page)).toHaveValue('I bought five lamps for 120 total');
    await expect(chat(page).getByRole('log')).toBeEmpty();
    await send(page, 'I bought five lamps for 100 total');
    await send(page, 'save it');
    await expect(chat(page)).toContainText('Nothing has been saved');
    await expect(page.getByTestId('ask-draft')).toContainText('$100.00');
    await words(page).fill('actually');
    await expect(button(page, 'Review item')).toBeDisabled();
    await words(page).clear();
    await button(page, 'Review item').click();
    const form = page.getByTestId('item-form');
    await expect(form.getByLabel('Cost per item')).toHaveValue('20');
    await form.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(page.getByTestId('ask-draft')).toHaveCount(0);
    await send(page, 'I sold one lamp for 35 with 5 shipping and 4 fees');
    await button(page, 'Review sale').click();
    const sale = page.getByTestId('sale-form');
    await expect(sale.getByTestId('sale-preview-profit')).toHaveText('$6.00');
    await sale.getByRole('button', { name: 'Record sale', exact: true }).click();
    await send(page, 'Find lamps');
    await expect(chat(page)).toContainText('4 on hand');
    await send(page, 'How much profit did I make this month?');
    await expect(chat(page).getByRole('log').locator(':scope > div').last()).toContainText('$6.00');
    await nav(page, 'Overview');
    await expect(page.getByTestId('hero-profit-value')).toHaveText('$6.00');
    expect(external).toEqual([]);
  });

  test('multiple turns, cancel review, reset and stock shortage never commit a draft', async ({ page }) => {
    await onboard(page, 'Small business');
    await addItem(page, { name: 'Red lamp', quantity: 2, cost: '10' });
    await nav(page, 'Ask StockPilot');
    await send(page, 'I bought two lamps');
    await send(page, '40 total');
    await send(page, 'What if I sell them for 100 total?');
    await expect(page.getByTestId('ask-draft')).toContainText('$40.00');
    await button(page, 'Add photos or import CSV').click();
    await expect(page.getByRole('button', { name: 'Import inventory CSV' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Review item and add photos' }).click();
    await expect(page.getByTestId('item-form').getByLabel('Cost per item')).toHaveValue('20');
    await page.getByTestId('item-form').getByRole('button', { name: 'Cancel' }).click();
    await page.getByTestId('discard-yes').click();
    await send(page, 'I sold three Red lamps for 100 total');
    await expect(button(page, 'Review sale')).toBeDisabled();
    await send(page, 'two');
    await expect(button(page, 'Review sale')).toBeEnabled();
    await button(page, 'Start over with a new chat').click();
    await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Discard' }).click();
    await expect(chat(page).getByRole('log')).toBeEmpty();
    await nav(page, 'Inventory');
    await expect(page.getByTestId('inventory-item')).toHaveCount(1);
  });

  test('attachments use the item photo and CSV preview forms', async ({ page }) => {
    await open(page);
    await button(page, 'Add photos or import CSV').click();
    await page.getByRole('button', { name: 'Import inventory CSV' }).click();
    const csv = page.getByTestId('import-dialog');
    await csv.getByTestId('import-file').setInputFiles({
      name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from('Item Name,SKU,Qty,Unit Cost\nTripod,CAM-1,2,9'),
    });
    await expect(csv.getByTestId('import-summary')).toContainText('1New item');
    await csv.getByRole('button', { name: 'Import 1 item' }).click();
    await button(page, 'Add photos or import CSV').click();
    await page.getByLabel('Item for photos').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Add photos to item' }).click();
    const item = page.getByTestId('item-form');
    await expect(item.getByLabel('Item name')).toHaveValue('Tripod');
    await expect(item.getByTestId('photo-input')).toHaveCount(1);
    await expect(item.getByText(/Scan with AI/)).toHaveCount(0);
    await item.getByTestId('photo-input').setInputFiles({
      name: 'camera.png', mimeType: 'image/png', buffer: await solidPng(page, 'blue'),
    });
    await expect(item.getByText('Cover')).toBeVisible();
    await item.getByRole('button', { name: 'Save changes' }).click();
    await button(page, 'Add photos or import CSV').click();
    await page.getByLabel('Item for photos').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Add photos to item' }).click();
    await expect(item.getByText('Cover')).toBeVisible();
  });

  test('blocked mic and late results preserve typing, leaving stops dictation', async ({ page }) => {
    await page.addInitScript(() => {
      let first = true;
      Object.defineProperty(window, 'SpeechRecognition', { value: class {
        onerror!: (event: unknown) => void;
        onresult!: (event: unknown) => void;
        start() {
          document.body.dataset.listening = 'yes';
          if (first) { first = false; this.onerror({ error: 'not-allowed' }); }
        }
        abort() {
          document.body.dataset.listening = 'no';
          this.onresult({ results: [{ isFinal: true, 0: { transcript: 'stale' } }] });
        }
      } });
    });
    await open(page);
    await expect(page.locator('body')).not.toHaveAttribute('data-listening', 'yes');
    await button(page, 'Dictate a message').click();
    await expect(chat(page)).toContainText('Microphone access was blocked');
    await button(page, 'Dictate a message').click();
    await words(page).fill('Find lamp');
    await expect(words(page)).toHaveValue('Find lamp');
    await expect(page.locator('body')).toHaveAttribute('data-listening', 'no');
    await button(page, 'Dictate a message').click();
    await expect(page.locator('body')).toHaveAttribute('data-listening', 'yes');
    await nav(page, 'Overview');
    await expect(page.locator('body')).toHaveAttribute('data-listening', 'no');
  });

  test('collector fallback, no sale, demo isolation and remaining navigation', async ({ page }) => {
    await page.addInitScript(() => {
      for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, key, { value: undefined });
    });
    await open(page, 'Collector', true);
    await expect(button(page, 'Record a sale')).toHaveCount(0);
    await expect(chat(page)).toContainText('keyboard mic');
    await send(page, 'I sold two lamps for 100 total');
    await expect(chat(page)).toContainText('Sales are turned off');
    await send(page, 'I bought two lamps for 40 total');
    await expect(page.getByTestId('ask-draft')).toBeVisible();
    await page.getByRole('button', { name: 'Exit demo' }).click();
    await expect(page.getByTestId('ask-draft')).toHaveCount(0);
    await expect(chat(page).getByRole('log')).toBeEmpty();
    for (const dest of ['Smart Insights', 'Count Check', 'Settings']) {
      await nav(page, dest);
      await expect(page.getByRole('heading', { level: 1, name: dest === 'Smart Insights' ? 'StockPilot Insights' : dest })).toBeVisible();
    }
  });

  test('narrow screen, keyboard and accessible unsaved review', async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 320, height: 520 });
    await send(page, 'I bought three lamps for 60 total');
    await noHorizontalOverflow(page);
    await expect(button(page, 'Send message')).toBeInViewport();
    await button(page, 'Review item').scrollIntoViewIfNeeded();
    await expect(button(page, 'Review item')).toBeInViewport();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations).toEqual([]);
  });
});
