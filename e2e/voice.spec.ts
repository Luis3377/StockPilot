import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';
import { addItem, nav, onboard } from './helpers';

const talk = (page: Page) => page.getByRole('button', { name: 'Talk to StockPilot' });
const voice = (page: Page) => page.getByTestId('voice');
async function preview(page: Page, text: string) {
  await voice(page).getByLabel('Your words').fill(text);
  await voice(page).getByRole('button', { name: 'Preview' }).click();
}

test('voice is absent in the regular build', async ({ page }) => {
  await onboard(page);
  await expect(talk(page)).toHaveCount(0);
});

test.describe('private beta voice', () => {
  test.use({ baseURL: 'http://localhost:' + BETA_PORT + '/' });

  test('one mic result, editable draft, explicit saves, inventory lookup and profit', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { value: class {
        onresult!: (event: unknown) => void;
        start() {
          this.onresult({ results: [{ isFinal: true, 0: { transcript: 'I bought five Xbox controllers for $100 total at a garage sale yesterday.' } }] });
        }
        abort() {}
      } });
    });
    await onboard(page);
    await talk(page).click();
    await voice(page).getByRole('button', { name: 'Start talking' }).click();
    await expect(voice(page).getByLabel('Your words')).toHaveValue(/five Xbox/);
    await voice(page).getByRole('button', { name: 'Preview' }).click();
    await expect(voice(page)).toContainText('$20.00 each');
    await voice(page).getByRole('button', { name: 'Review item' }).click();
    const form = page.getByTestId('item-form');
    await expect(form.getByLabel('Item name')).toHaveValue('Xbox controllers');
    await expect(form.getByLabel('Cost per item')).toHaveValue('20');
    await expect(form.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('5');
    await form.getByRole('button', { name: 'Cancel' }).click();
    await page.getByTestId('discard-yes').click();
    await expect(page.getByTestId('hero-profit')).toHaveCount(0);
    await talk(page).click();
    await preview(page, 'Bought 5 Xbox controllers for $100 total');
    await voice(page).getByRole('button', { name: 'Review item' }).click();
    await form.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(form).toBeHidden();
    await talk(page).click();
    await preview(page, 'I sold 1 Xbox controllers on eBay for $35 with $5 shipping and $4 fees');
    await voice(page).getByRole('button', { name: 'Review sale' }).click();
    const sale = page.getByTestId('sale-form');
    await expect(sale.getByLabel('Shipping you paid')).toHaveValue('5.00');
    await expect(sale.getByLabel('Where did it sell?')).toHaveValue('eBay');
    await expect(page.getByTestId('hero-profit-value')).toHaveText('$0.00');
    await sale.getByRole('button', { name: 'Record sale', exact: true }).click();
    await expect(page.getByTestId('hero-profit-value')).toHaveText('$6.00');
    await talk(page).click();
    await preview(page, 'How much money have I made this month?');
    await expect(voice(page)).toContainText('$6.00');
    await preview(page, 'Find Xbox');
    await expect(voice(page)).toContainText('4 on hand');
    await voice(page).getByRole('button', { name: 'Done' }).click();
    await expect(voice(page)).toBeHidden();
  });

  test('blocked mic, ambiguous totals and mismatched or insufficient stock', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
      Object.defineProperty(window, 'webkitSpeechRecognition', { value: class {
        onerror!: (event: unknown) => void;
        start() { this.onerror({ error: 'not-allowed' }); }
        abort() {}
      } });
    });
    await onboard(page);
    await nav(page, 'Inventory');
    await addItem(page, { name: 'Red lamp', quantity: 1 });
    await talk(page).click();
    await voice(page).getByRole('button', { name: 'Start talking' }).click();
    await expect(voice(page)).toContainText('Microphone access was blocked');
    await preview(page, 'Bought 2 lamps for 10');
    await expect(voice(page)).toContainText('total or the price per item');
    await voice(page).getByRole('button', { name: 'Each', exact: true }).click();
    await expect(voice(page)).toContainText('$20.00 total');
    await preview(page, 'Sold 2 lamps for 15 each');
    await expect(voice(page).getByRole('button', { name: 'Review sale' })).toBeDisabled();
    await voice(page).getByLabel('Confirm inventory item').selectOption({ index: 1 });
    await expect(voice(page)).toContainText('Only 1 available');
    await expect(voice(page).getByRole('button', { name: 'Review sale' })).toBeDisabled();
  });

  test('late recognition cannot replace typed input after stop or close', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { value: class {
        onresult!: (event: unknown) => void;
        start() {
          window.addEventListener('late-speech', () => this.onresult({
            results: [{ isFinal: true, 0: { transcript: 'Sold a bike for 999' } }],
          }), { once: true });
        }
        abort() { document.body.dataset.micStopped = 'yes'; }
      } });
    });
    await onboard(page);
    await page.setViewportSize({ width: 320, height: 740 });
    await talk(page).click();
    await expect(page.locator('body')).not.toHaveAttribute('data-mic-stopped');
    await voice(page).getByRole('button', { name: 'Start talking' }).click();
    await voice(page).getByRole('button', { name: 'Stop listening' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-mic-stopped', 'yes');
    await preview(page, 'I bought a lamp for 20');
    await page.evaluate(() => window.dispatchEvent(new Event('late-speech')));
    await expect(voice(page).getByLabel('Your words')).toHaveValue('I bought a lamp for 20');
    expect(await voice(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const audit = await new AxeBuilder({ page }).include('[data-testid="voice"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(audit.violations.map(v => v.id)).toEqual([]);
  });

  test('keyboard fallback works without speech support and respects collector mode', async ({ page }) => {
    await page.addInitScript(() => {
      for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, key, { value: undefined });
    });
    await onboard(page, 'Collector');
    await talk(page).click();
    await expect(voice(page)).toContainText('microphone on your keyboard');
    await preview(page, 'I sold one lamp for $35');
    await expect(voice(page)).toContainText('Sales are turned off');
    await preview(page, 'I bought two lamps for 10 each');
    await expect(voice(page)).toContainText('$20.00 total');
    await voice(page).getByLabel('Your words').fill('I bought two lamps for 20 each');
    await expect(voice(page).getByRole('button', { name: 'Review item' })).toHaveCount(0);
  });
});

test.describe('quick entry announcements', () => {
  test.use({ baseURL: 'http://localhost:' + BETA_PORT + '/' });
  test('the preview updates an existing live region and hiding stops dictation with a message', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { value: class {
        start() {}
        abort() { document.body.dataset.micStopped = 'yes'; }
      } });
    });
    await onboard(page);
    await talk(page).click();
    const live = page.getByTestId('voice-preview');
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await expect(live).toBeEmpty();
    await live.evaluate(el => el.setAttribute('data-original', 'yes'));
    await voice(page).getByRole('button', { name: 'Start talking' }).click();
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('body')).toHaveAttribute('data-mic-stopped', 'yes');
    await expect(voice(page)).toContainText('Listening stopped when you left the app.');
    await preview(page, 'I bought three lamps for $45 total');
    await expect(live).toHaveAttribute('data-original', 'yes');
    await expect(live).toContainText('$45.00 total');
  });
});
