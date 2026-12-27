import { emit, OFFER, simulateMedia } from './voiceMedia';
import { expect, test, type Page } from '@playwright/test';
import { mockStatus, answer } from '../src/ai/assistant/mock';
import { ASK_TEST_PORT } from '../playwright.config';
import { nav, onboard } from './helpers';

const origin = 'http://localhost:' + ASK_TEST_PORT;
test.use({ baseURL: origin });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function setup(page: Page, mode = '') {
  const routes: string[] = [], chat: string[] = [];
  await simulateMedia(page);
  await page.route('**/*', route => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/ai/')) return route.continue();
    const path = url.pathname.slice('/api/ai/'.length);
    routes.push(path);
    if (path === 'status') return route.fulfill({ json: { ...mockStatus, features: { chat: true, voice: true },
      limits: { ...mockStatus.limits, voice: { blockSeconds: 60, maxCallSeconds: 600 } } } });
    expect(r.headers()['x-stockpilot-consent']).toBe(mockStatus.consent.required);
    const data = r.postDataJSON();
    if (path === 'chat') {
      chat.push(r.postData()!);
      return route.fulfill({ contentType: 'text/event-stream', body: answer('Text response') });
    }
    if (path === 'voice/close') {
      expect(data).toEqual(mode === 'busy' ? {} : { callId: 'test' });
      return route.fulfill({ json: { usedSeconds: 2, chargedMicros: 2000, allowance: mockStatus.allowance } });
    }
    if (path === 'voice/session') {
      expect(data).toMatchObject({ offer: OFFER, context: { dataset: 'demo' } });
      if (mode === 'busy') return route.fulfill({ status: 409, json: { error: { code: 'voice_busy' } } });
    } else {
      expect(path).toBe('voice/renew');
      expect(data).toEqual({ callId: 'test' });
      if (mode === 'deny') return route.fulfill({ status: 429, json: { error: { code: 'voice_allowance_used' } } });
    }
    const renew = path === 'voice/renew';
    return route.fulfill({ status: renew ? 200 : 201, json: { callId: 'test', answer: 'v=0', maxCallSeconds: 600,
      block: { seconds: 60, endsAt: new Date(Date.now() + (renew ? 75000 : mode === 'deny' || mode === 'renew' ? 16500 : 60000)).toISOString() },
      remaining: { daySeconds: renew ? 480 : 540, monthSeconds: 3540 } } });
  });
  await onboard(page, 'Reseller', true);
  await nav(page, 'Ask StockPilot');
  await expect(button(page, 'Talk to StockPilot')).toHaveCount(0);
  await page.getByRole('switch', { name: 'AI' }).click();
  await button(page, 'Turn on AI').click();
  await button(page, 'Talk to StockPilot').click();
  expect(routes).toEqual(['status']);
  await button(page, 'Start voice call').click();
  if (mode !== 'busy') await expect(button(page, 'Mute')).toBeEnabled();
  return { routes, chat };
}
const input = { type: 'session.input_transcript.delta', delta: 'Private spoken words' };
const output = { type: 'session.output_transcript.delta', delta: 'I can help with that.' };
const event = (type: string, item?: object) => ({ type: 'response.event', delegation_id: 'd', event: { type: 'response.' + type, response: { id: 'r' }, item } });
const proposal = event('output_item.done', { type: 'function_call', name: 'propose_purchase', call_id: 'one',
  arguments: JSON.stringify({ items: [{ name: 'Blue lamp', quantity: 2, unit_cost: 20, total_cost: null,
    purchase_date: null, category: null, condition: null, source: null }] }) });

test('voice uses shared review cards, transcript, mute and interruption with no replay into text', async ({ page }) => {
  const { routes, chat } = await setup(page);
  const modal = page.getByRole('dialog');
  await button(page, 'Mute').click();
  expect(await page.evaluate(() => window.sim.track.enabled)).toBe(false);
  await button(page, 'Unmute').click();
  await emit(page, input, event('created'), proposal, proposal);
  await expect(modal.getByText('Thinking')).toBeVisible();
  await expect(modal.getByTestId('assistant-card')).toHaveCount(0);
  await emit(page, event('completed'), output);
  await expect(modal.getByText(/StockPilot is speaking/)).toBeVisible();
  await expect(modal.getByTestId('assistant-card')).toContainText('$40.00');
  await expect(modal.getByRole('button', { name: 'Review item' })).toHaveCount(0);
  await button(page, 'Captions').click();
  await expect(modal.getByText(/Private spoken words/)).toHaveCount(0);
  await button(page, 'Captions').click();
  await button(page, 'Interrupt').click();
  expect(await page.locator('audio').last().evaluate(el => (el as HTMLAudioElement).muted)).toBe(true);
  await emit(page, { ...output, delta: 'Ignore me' }, { ...input, delta: 'Thanks' }, { ...output, delta: 'Anytime.' });
  await button(page, 'End call').click();
  await expect.poll(() => routes).toEqual(['status', 'voice/session', 'voice/close']);
  const result = await page.evaluate(() => ({ stopped: window.sim.track.stopped, sent: window.sim.sent.map(s => JSON.parse(s).type) }));
  expect(result).toEqual({ stopped: true, sent: ['response.item.create', 'response.create', 'session.close'] });
  await expect(page.getByRole('log')).toContainText('Private spoken words');
  await expect(page.getByRole('log')).not.toContainText('Ignore me');
  await expect(button(page, 'Review item')).toBeEnabled();
  await page.getByLabel('Message StockPilot').fill('Text only');
  await button(page, 'Send message').click();
  await expect(page.getByText('Text response')).toBeVisible();
  expect(chat[0]).not.toContain('Private spoken words');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Private spoken words');
});

test('busy call offers explicit remote close without starting another session', async ({ page }) => {
  const { routes } = await setup(page, 'busy');
  await button(page, 'End the other call').click();
  await expect.poll(() => routes).toEqual(['status', 'voice/session', 'voice/close']);
});

test('renewal refusal counts down and closes without spending a second block', async ({ page }) => {
  await page.clock.install();
  const { routes } = await setup(page, 'deny');
  await expect(page.getByText(/seconds left/)).toBeVisible();
  await page.clock.fastForward(18_000);
  await expect.poll(() => routes).toEqual(['status', 'voice/session', 'voice/renew', 'voice/close']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('renewal, a cancelled tool batch and page hide', async ({ page }) => {
  const { routes } = await setup(page, 'renew');
  await expect.poll(() => routes).toContain('voice/renew');
  await emit(page, event('created'), proposal, event('cancelled'));
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => routes).toEqual(['status', 'voice/session', 'voice/renew', 'voice/close']);
  expect(await page.evaluate(() => window.sim.track.stopped)).toBe(true);
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
});

test('disconnect permits brief recovery then closes on sustained loss', async ({ page }) => {
  await page.clock.install();
  const { routes } = await setup(page);
  await page.evaluate(() => window.sim.disconnect!('disconnected'));
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await page.clock.fastForward(3000);
  await page.evaluate(() => window.sim.disconnect!('connected'));
  await expect(page.getByText('Listening')).toBeVisible();
  await page.evaluate(() => window.sim.disconnect!('disconnected'));
  await page.clock.fastForward(5100);
  await expect.poll(() => routes).toContain('voice/close');
});

test('VX-01 audio outlasts captions and speech interrupts even without a new caption', async ({ page }) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => { window.sim.level = .1; });
  await emit(page, output);
  await page.clock.runFor(2300);
  await expect(button(page, 'Interrupt')).toBeVisible();
  await emit(page, input);
  expect(await page.locator('audio').last().evaluate(el => (el as HTMLAudioElement).muted)).toBe(true);
  await emit(page, output);
  await page.clock.runFor(300);
  await expect(button(page, 'Interrupt')).toBeVisible();
  await page.evaluate(() => { window.sim.level = 0; });
  await page.clock.runFor(800);
  await expect(page.getByText('Listening')).toBeVisible();
  await page.evaluate(() => { window.sim.level = .2; });
  await page.clock.runFor(300);
  await button(page, 'Interrupt').click();
  await button(page, 'End call').click();
});

test('VX-03 a phone shows the latest answer alongside a draft', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await setup(page);
  await emit(page, input, event('created'), proposal, event('completed'), { ...output,
    delta: 'I drafted two blue lamps at twenty dollars each. Review the quantity and price when you return to the chat.' });
  await expect(page.locator('[data-speaker=StockPilot]')).toBeInViewport({ ratio: .99 });
  await expect(button(page, 'Interrupt')).toBeInViewport();
  await button(page, 'End call').click();
});
