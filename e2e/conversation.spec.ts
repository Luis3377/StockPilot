import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';
import { addItem, nav, onboard } from './helpers';

test.use({ baseURL: 'http://localhost:' + BETA_PORT + '/' });

const chat = (page: Page) => page.getByTestId('conversation');
async function openChat(page: Page) {
  await page.getByRole('button', { name: 'Talk to StockPilot' }).click();
  await page.getByRole('button', { name: /Voice conversation/ }).click();
  await expect(chat(page)).toBeVisible();
}
async function send(page: Page, text: string) {
  await chat(page).getByLabel('Your reply').fill(text);
  await chat(page).getByRole('button', { name: 'Send reply' }).click();
}
async function mockAudio(page: Page, local = true) {
  await page.addInitScript(hasLocal => {
    Object.defineProperty(window, 'SpeechRecognition', { value: class {
      onresult!: (event: unknown) => void;
      start() {
        document.body.dataset.mic = 'on';
        window.addEventListener('test-words', e => this.onresult({
          results: [{ isFinal: true, 0: { transcript: (e as CustomEvent).detail } }],
        }), { once: true });
      }
      abort() { document.body.dataset.mic = 'off'; }
    } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
      text: string;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ localService: hasLocal, lang: 'en-US', default: true }],
      speak(u: { text: string; onend: () => void }) {
        document.body.dataset.spoken = u.text;
        document.body.dataset.overlap = document.body.dataset.mic;
        window.addEventListener('test-finish', () => u.onend(), { once: true });
      },
      cancel() { document.body.dataset.cancelled = 'yes'; },
    } });
  }, local);
}
async function say(page: Page, words: string) {
  await expect(page.locator('body')).toHaveAttribute('data-mic', 'on');
  await page.evaluate(detail => window.dispatchEvent(new CustomEvent('test-words', { detail })), words);
}
async function finish(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('test-finish')));
}

test('spoken purchase, clarification and correction, then pause for manual review', async ({ page }) => {
  await mockAudio(page);
  await onboard(page);
  await openChat(page);
  const body = page.locator('body');
  await expect(body).not.toHaveAttribute('data-mic');
  await chat(page).getByRole('button', { name: 'Start voice' }).click();
  await say(page, 'I bought five Xbox controllers');
  await expect(body).toHaveAttribute('data-spoken', /How much did you pay/);
  await expect(body).toHaveAttribute('data-overlap', 'off');
  await finish(page);
  await say(page, '100 dollars');
  await expect(body).toHaveAttribute('data-spoken', /total or the price/);
  await finish(page);
  await say(page, 'total');
  await expect(body).toHaveAttribute('data-spoken', /20.00 each/);
  await finish(page);
  await say(page, 'Actually 90 total');
  await expect(body).toHaveAttribute('data-spoken', /18.00 each/);
  await finish(page);
  await say(page, 'What if I sell them for 35 each?');
  await expect(body).toHaveAttribute('data-spoken', /85.00 profit/);
  await finish(page);
  await say(page, 'save it');
  await expect(body).toHaveAttribute('data-spoken', /Nothing has been saved/);
  await finish(page);
  await expect(chat(page).getByRole('button', { name: 'Resume voice' })).toBeVisible();
  await chat(page).getByRole('button', { name: 'Review item' }).click();
  const form = page.getByTestId('item-form');
  await expect(form.getByLabel('Cost per item')).toHaveValue('18');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await page.getByTestId('discard-yes').click();
  await expect(page.getByTestId('hero-profit')).toHaveCount(0);
});

test('interrupting, pausing and cancelling reject late callbacks', async ({ page }) => {
  await mockAudio(page);
  await onboard(page);
  await openChat(page);
  await chat(page).getByRole('button', { name: 'Start voice' }).click();
  await say(page, 'I bought two lamps');
  await chat(page).getByRole('button', { name: 'Interrupt and speak' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-cancelled', 'yes');
  await finish(page);
  await say(page, 'pause');
  await expect(page.locator('body')).toHaveAttribute('data-mic', 'off');
  await chat(page).getByRole('button', { name: 'Resume voice' }).click();
  await chat(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-mic', 'off');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('test-words', { detail: '999 each' })));
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(chat(page)).not.toContainText('999');
  await expect(chat(page)).toContainText('How much did you pay');
  await expect(chat(page).getByRole('button', { name: 'Resume voice' })).toBeVisible();
});

test('no remote playback when a local voice is unavailable, keyboard works at 320px', async ({ page }) => {
  await mockAudio(page, false);
  await onboard(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await openChat(page);
  await chat(page).getByRole('button', { name: 'Start voice' }).click();
  await say(page, 'I bought three lamps');
  await expect(chat(page)).toContainText('No local English voice');
  await expect(page.locator('body')).not.toHaveAttribute('data-spoken');
  await expect(page.locator('body')).toHaveAttribute('data-mic', 'off');
  await send(page, '45');
  await chat(page).getByRole('button', { name: 'Each', exact: true }).click();
  await expect(chat(page)).toContainText('$135.00 total');
  await expect(chat(page).evaluate(e => e.scrollWidth <= e.clientWidth)).resolves.toBe(true);
  const report = await new AxeBuilder({ page }).include('[data-testid="conversation"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(report.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  await chat(page).getByRole('button', { name: 'Start over' }).click();
  await chat(page).getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(chat(page)).not.toContainText('lamps for');
  await expect(chat(page).getByRole('button', { name: 'Review item' })).toHaveCount(0);
});

test('typed inventory follow-up, fee and shipping, review without saving', async ({ page }) => {
  await onboard(page);
  await nav(page, 'Inventory');
  await addItem(page, { name: 'Red lamp', quantity: 2 });
  await openChat(page);
  await send(page, 'Find red lamp');
  await send(page, 'I sold it for $50');
  await send(page, 'Shipping was 5');
  await send(page, 'Fees were 4');
  await send(page, 'How many would be left?');
  await expect(chat(page)).toContainText('1 left.');
  await chat(page).getByRole('button', { name: 'Review sale' }).click();
  await expect(page.getByTestId('sale-form').getByLabel('Shipping you paid')).toHaveValue('5.00');
});

test('an ambiguous correction blocks Review until quantity or price is clear', async ({ page }) => {
  await onboard(page);
  await openChat(page);
  await send(page, 'I bought five controllers for 100 total');
  const review = chat(page).getByRole('button', { name: 'Review item' });
  await expect(review).toBeEnabled();
  await send(page, 'make it 90');
  await expect(chat(page)).toContainText('5 × controllers · $100.00 total');
  await expect(review).toBeDisabled();
  await chat(page).getByRole('button', { name: 'Price', exact: true }).click();
  await expect(review).toBeDisabled();
  await chat(page).getByRole('button', { name: 'Total', exact: true }).click();
  await expect(chat(page)).toContainText('5 × controllers · $90.00 total');
  await review.click();
  await expect(page.getByTestId('item-form').getByLabel('Cost per item')).toHaveValue('18');
});

test('sale rate, possessive name, blocked count change and confirmed percentage fee', async ({ page }) => {
  await onboard(page);
  await nav(page, 'Inventory');
  await addItem(page, { name: 'Nintendo 64', quantity: 60 });
  await openChat(page);
  await send(page, 'I sold my Nintendo 64 at 30');
  const review = chat(page).getByRole('button', { name: 'Review sale' });
  await expect(review).toBeEnabled();
  await send(page, 'make that 40');
  await expect(review).toBeDisabled();
  await send(page, 'price');
  await expect(chat(page)).toContainText('1 × Nintendo 64 · $40.00 total');
  await send(page, 'fees were ten percent');
  await expect(review).toBeDisabled();
  await chat(page).getByRole('button', { name: 'Use fee' }).click();
  await expect(chat(page)).toContainText('Fees $4.00');
  await expect(review).toBeEnabled();
});

test('leaving the app pauses voice and explains the pause on return', async ({ page }) => {
  await mockAudio(page);
  await onboard(page);
  await openChat(page);
  await chat(page).getByRole('button', { name: 'Start voice' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(page.locator('body')).toHaveAttribute('data-mic', 'off');
  await expect(chat(page)).toContainText('Voice paused when you left the app.');
});
