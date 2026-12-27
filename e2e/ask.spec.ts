import { readdirSync, readFileSync } from 'node:fs';
import { insidePhone, phoneViewport } from './phoneViewport';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';
import { addItem, nav, noHorizontalOverflow, onboard, openItem, solidPng, type Mode } from './helpers';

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

test('SP-057 production ships neither the Ask chunk nor shared conversation code', () => {
  // Inspect every emitted JS chunk, including unreachable dynamic imports. Check the
  // same markers on the beta build so a copy change cannot silently weaken the test.
  function assets(folder: string) {
    const files = readdirSync(folder).filter(name => /\.(js|css)$/.test(name));
    const contents = files.map(file => readFileSync(folder + '/' + file, 'utf8'));
    return { files, contains: (marker: string) => contents.some(text => text.includes(marker)) };
  }
  const regular = assets('dist/assets');
  const beta = assets('dist-beta-test/assets');
  for (const marker of [
    '/ask', 'Start over with a new chat', '.ask-orb', 'I kept the draft unchanged',
    'Talk to StockPilot', '.sp-voice-orb', 'Listening stopped when you left the app',
  ]) {
    expect(beta.contains(marker), 'Missing beta control for ' + marker).toBe(true);
    expect(regular.contains(marker), 'Production contains ' + marker).toBe(false);
  }
  expect(regular.files.filter(name => /^(AskPage|VoiceDialog)-/.test(name))).toEqual([]);
});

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
    await nav(page, 'Ask StockPilot');
    await expect(words(page)).toHaveValue('Find lamp');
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

  test('SP-055 keyboard shrink reveals the newest answer only while composing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page);
    await send(page, 'How much profit did I make this month?');
    await send(page, 'How many items do I have?');
    const reply = chat(page).getByRole('log').locator(':scope > div').last().locator('p').last();
    await words(page).focus();
    for (const height of [420, 360]) {
      await page.setViewportSize({ width: 390, height });
      await expect(words(page)).toBeFocused();
      await expect(reply).toBeInViewport({ ratio: 0.99 });
      await expect(button(page, 'Send message')).toBeInViewport({ ratio: 0.99 });
    }
    await words(page).blur();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.locator('#speech-privacy')).toBeVisible();
  });

  test('SP-061 Ask follows a panned keyboard, multiline typing, rotation and dismissal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, 'Reseller', true);
    await send(page, 'How much profit did I make this month?');
    await send(page, 'How many items do I have?');
    const reply = chat(page).locator('[data-reply]').last();
    const log = chat(page).getByRole('region', { name: 'Chat and drafts' });
    const tabs = page.getByRole('navigation', { name: 'Main' });
    const controls = [chat(page).locator('form'), words(page), button(page, 'Send message')];
    await words(page).focus();
    await expect(tabs).toBeVisible();
    await phoneViewport(page, 328, 336);
    await insidePhone(...controls, reply);
    await expect(tabs).toBeHidden();
    await expect(page.locator('#speech-privacy')).toBeVisible();
    expect(await log.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(328 * 0.55);
    const single = await words(page).evaluate(el => el.clientHeight);
    await words(page).fill('I bought two lamps\nfor 40 total\nyesterday');
    await phoneViewport(page, 328, 105, true);
    await insidePhone(...controls, reply);
    expect(await words(page).evaluate(el => el.clientHeight)).toBeGreaterThan(single);
    expect(await log.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(328 * 0.55);
    await page.setViewportSize({ width: 664, height: 390 });
    await phoneViewport(page, 218, 172);
    await insidePhone(...controls, reply);
    expect(await log.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(218 * 0.55);
    await words(page).blur();
    await phoneViewport(page);
    await expect(tabs).toBeVisible();
    await expect(page.locator('header').first()).toBeVisible();
    await expect(words(page)).toHaveValue('I bought two lamps\nfor 40 total\nyesterday');
    await page.setViewportSize({ width: 390, height: 664 });
    await insidePhone(...controls, tabs);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('SP-055 resizing leaves a focused inventory picker alone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 540 });
    await open(page);
    await send(page, 'I sold two lamps for 60 total');
    const picker = chat(page).getByLabel('Confirm inventory item');
    await picker.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await picker.focus();
    const area = chat(page).getByRole('region', { name: 'Chat and drafts' });
    const before = await area.evaluate(el => el.scrollTop);
    expect(before).toBeGreaterThan(0);
    await page.setViewportSize({ width: 390, height: 490 });
    await expect(picker).toBeFocused();
    await expect(picker).toBeInViewport({ ratio: 0.99 });
    await expect(area).toHaveJSProperty('scrollTop', before);
    await phoneViewport(page, 340, 150);
    await insidePhone(picker);
    // More room can clamp scrollTop to a smaller maximum. Never jump back to the reply.
    const max = await area.evaluate(el => el.scrollHeight - el.clientHeight);
    await expect(area).toHaveJSProperty('scrollTop', Math.min(before, max));
  });

  test('SP-059 a sale elsewhere prompts for the new quantity and accepts one', async ({ page }) => {
    await onboard(page);
    await addItem(page, { name: 'Red lamp', quantity: 2, cost: '10' });
    await nav(page, 'Ask StockPilot');
    await send(page, 'I sold two Red lamps for 60 total');
    await expect(button(page, 'Review sale')).toBeEnabled();
    await openItem(page, 'Red lamp');
    await page.getByRole('button', { name: 'Record sale' }).click();
    const form = page.getByTestId('sale-form');
    await form.getByLabel('Sale price').fill('25');
    await form.getByRole('button', { name: 'Record sale' }).click();
    await expect(page.getByTestId('item-quantity')).toHaveText('1');
    await nav(page, 'Ask StockPilot');
    await expect(button(page, 'Review sale')).toBeDisabled();
    await expect(chat(page)).toContainText('Only 1 available. How many did you sell?');
    await send(page, '1');
    await expect(button(page, 'Review sale')).toBeEnabled();
    await expect(page.getByTestId('ask-draft')).toContainText('1 × Red lamp');
    await expect(page.getByTestId('ask-draft')).toContainText('$60.00');
  });

  test('SP-056 keeps messages, draft and unsent text across tabs, but never across reload', async ({ page }) => {
    await open(page);
    await send(page, 'I bought two lamps for 40 total');
    await words(page).fill('actually 36 total');
    for (const tab of ['Inventory', 'Settings']) {
      await nav(page, tab);
      await expect(chat(page)).toHaveCount(0);
      await nav(page, 'Ask StockPilot');
      await expect(page.getByTestId('ask-draft')).toContainText('$40.00');
      await expect(words(page)).toHaveValue('actually 36 total');
      await expect(button(page, 'Review item')).toBeDisabled();
    }
    await button(page, 'Send message').click();
    await expect(page.getByTestId('ask-draft')).toContainText('$36.00');
    await expect(chat(page).getByRole('log').locator(':scope > div')).toHaveCount(2);
    await page.reload();
    await expect(chat(page).getByRole('log')).toBeEmpty();
    await expect(page.getByTestId('ask-draft')).toHaveCount(0);
  });

  test('SP-056 mode and currency changes while away clear Ask even after switching back', async ({ page }) => {
    await open(page);
    for (const change of ['mode', 'currency']) {
      await send(page, 'I bought two lamps for 40 total');
      await words(page).fill('unsent correction');
      await nav(page, 'Settings');
      if (change === 'mode') {
        for (const mode of ['Collector', 'Reseller']) {
          await page.getByTestId('mode-switcher').filter({ visible: true }).click();
          await page.getByRole('menuitemradio', { name: new RegExp('^' + mode) }).click();
        }
      } else {
        for (const currency of ['EUR', 'USD']) await page.getByLabel('Currency', { exact: true }).selectOption(currency);
      }
      await nav(page, 'Ask StockPilot');
      await expect(chat(page).getByRole('log')).toBeEmpty();
      await expect(words(page)).toHaveValue('');
      await expect(page.getByTestId('ask-draft')).toHaveCount(0);
    }
  });

  test('SP-056 demo reset clears drafts here and in another open tab', async ({ page, context }) => {
    await open(page, 'Reseller', true);
    await send(page, 'I bought two lamps for 40 total');
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(chat(other).getByRole('log')).toBeEmpty();
    await send(other, 'I bought three hats for 18 total');
    await expect(other.getByTestId('ask-draft')).toBeVisible();
    await nav(page, 'Settings');
    await page.getByRole('button', { name: 'Reset demo data' }).click();
    await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Reset demo' }).click();
    await expect(page.getByText('Demo data reset.')).toBeVisible();
    await nav(page, 'Ask StockPilot');
    for (const tab of [page, other]) {
      await expect(chat(tab).getByRole('log')).toBeEmpty();
      await expect(tab.getByTestId('ask-draft')).toHaveCount(0);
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
