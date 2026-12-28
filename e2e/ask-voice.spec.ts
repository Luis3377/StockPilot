import { emit, OFFER, simulateMedia } from './voiceMedia';
import { expect, test, type Page } from '@playwright/test';
import { mockStatus, answer } from '../src/ai/assistant/mock';
import { ASK_TEST_PORT } from '../playwright.config';
import { insidePhone, phoneViewport } from './phoneViewport';
import { nav, onboard } from './helpers';

const origin = 'http://localhost:' + ASK_TEST_PORT;
test.use({ baseURL: origin });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function setup(page: Page, mode = '') {
  const max = mode === 'five' ? 300 : 600;
  const now = Date.now();
  if (mode === 'five') await page.clock.setFixedTime(now);
  const routes: string[] = [], chat: string[] = [];
  await simulateMedia(page);
  await page.route('**/*', route => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/ai/')) return route.continue();
    const path = url.pathname.slice('/api/ai/'.length);
    routes.push(path);
    if (path === 'status') return route.fulfill({ json: { ...mockStatus, features: { chat: true, voice: true },
      limits: { ...mockStatus.limits, voice: { blockSeconds: 60, maxCallSeconds: max } } } });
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
    return route.fulfill({ status: renew ? 200 : 201, json: { callId: 'test', answer: 'v=0', maxCallSeconds: max,
      block: { seconds: 60, endsAt: new Date(mode === 'five' ? now + 60000 * (1 + routes.filter(r=>r==='voice/renew').length) : Date.now() + (renew ? 75000 : mode === 'deny' || mode === 'renew' ? 16500 : 60000)).toISOString() },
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
  return { routes, chat, now };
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

const minimize = (p: Page) => button(p, 'Minimize voice').click();
const bar = (p: Page) => p.getByRole('group', { name:'Live voice controls' });
const messages = (p: Page) => p.getByRole('log', {name:'Messages'});
const complete = {type:'session.output_transcript.done'};
const piece = (who: typeof input, delta:string, start_ms:number, end_ms:number) => ({...who, delta, start_ms, end_ms});

test('overlap and late captions stay paired through collapse, interruption and reconnect', async ({page}) => {
  const {routes} = await setup(page);
  await emit(page, piece(input,"Hey, how’s it",100,700),piece(output,'Good,',600,850));
  await minimize(page);
  await expect(bar(page)).toBeVisible();
  await emit(page, piece(output,' today?',1100,1500),piece(input,' going?',710,970),
    piece(output,' thanks! How can I help',860,1090),complete);
  await expect(messages(page).locator('[data-voice-turn]')).toHaveCount(1);
  await expect(messages(page)).toContainText('Hey, how’s it going?');
  await expect(messages(page)).toContainText('Good, thanks! How can I help today?');
  await button(page,'Expand voice').click();
  await expect(page.getByRole('log',{name:'Call transcript'})).toContainText('Hey, how’s it going?');
  await page.evaluate(() => window.sim.disconnect!('disconnected'));
  await minimize(page);
  await expect(bar(page).getByRole('status')).toHaveText('Reconnecting');
  await page.evaluate(() => window.sim.disconnect!('connected'));
  await emit(page, piece(input,'What sold?',2000,2600),piece(output,'First',2700,2950));
  await button(page,'Interrupt').click();
  await emit(page, piece(output,' ignored',2960,2990), piece(input,'Just lamps',3100,3500),
    piece(output,' too late',3000,3060),piece(output,'Two lamps',3700,3900),complete);
  await expect(messages(page)).not.toContainText(/ignored|too late/);
  await expect(messages(page)).toContainText('Interrupted');
  await expect(messages(page)).toContainText('Two lamps');
  expect(routes).toEqual(['status','voice/session']);
  expect(await page.evaluate(() => window.sim.track.stopped)).toBe(false);
  await button(page,'End call').click();
  await expect.poll(() => routes).toEqual(['status','voice/session','voice/close']);
  await expect(messages(page).locator('[data-voice-turn]')).toHaveCount(3);
  await expect(messages(page)).toContainText('Two lamps');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Two lamps');
});

test('scrollback stays put until New reply is activated, including after the call', async ({page}) => {
  await setup(page);
  await minimize(page);
  const log = page.getByRole('region',{name:'Chat and drafts'});
  await emit(page,...Array.from({length:14},(_,i)=>[{...input,delta:'Which product '+i+'?'},output,complete]).flat());
  await expect(messages(page).locator('[data-voice-turn]')).toHaveCount(14);
  await expect.poll(() => log.evaluate(e => e.scrollTop)).toBeGreaterThan(100);
  await log.focus();
  await page.keyboard.press('Home');
  await expect.poll(() => log.evaluate(e => e.scrollTop)).toBe(0);
  await emit(page,input,{...output,delta:'A new spoken reply.'},complete);
  await expect(button(page,'New reply')).toBeVisible();
  expect(await log.evaluate(e => e.scrollTop)).toBe(0);
  await button(page,'End call').click();
  await expect(button(page,'New reply')).toBeVisible();
  expect(await log.evaluate(e => e.scrollTop)).toBe(0);
  await button(page,'New reply').press('Enter');
  await expect(messages(page).getByText('A new spoken reply.')).toBeInViewport();
  await expect(button(page,'New reply')).toHaveCount(0);
});

test('keyboard controls expose call status, timer, mute and transcript without stealing focus', async ({page}) => {
  await setup(page);
  await page.keyboard.press('Escape');
  await expect(button(page,'Expand voice')).toBeFocused();
  await expect(bar(page).getByRole('status')).toHaveText('Listening');
  await expect(bar(page).getByRole('timer')).toHaveAccessibleName('Voice time left');
  await page.keyboard.press('Shift+Tab');
  await expect(button(page,'End call')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page,'Mute')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(bar(page).getByRole('status')).toHaveText('Microphone muted');
  await expect(button(page,'Unmute')).toHaveAttribute('aria-pressed','true');
  await emit(page,output);
  await expect(button(page,'Unmute')).toBeFocused();
  await expect(messages(page)).toHaveAccessibleName('Messages');
  await expect(messages(page)).toContainText('StockPilot AI');
  await page.keyboard.press('Tab');
  await expect(button(page,'Interrupt')).toBeFocused();
  await page.keyboard.press('Enter');
  await button(page,'End call').press('Enter');
  await expect(bar(page)).toHaveCount(0);
});

test('a confirmed save refreshes the same live session and an item opens over Ask', async ({page}) => {
  const {routes} = await setup(page);
  await minimize(page);
  await emit(page,input,event('created'),proposal,event('completed'));
  await button(page,'Review item').click();
  await button(page,'Add item').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
  await emit(page,event('created'),event('output_item.done',{type:'function_call',name:'find_items',
    arguments:JSON.stringify({query:'Blue lamp',limit:1}),call_id:'lookup'}),event('completed'));
  const found = await page.evaluate(() => {
    const sent = window.sim.sent.map(s => JSON.parse(s)).find(m=>m.item?.call_id==='lookup');
    return JSON.parse(sent.item.output).items[0];
  });
  expect(found).toMatchObject({name:'Blue lamp',quantity:2});
  await emit(page,event('created'),event('output_item.done',{type:'function_call',name:'propose_sale',call_id:'sale',
    arguments:JSON.stringify({item_id:found.item_id,quantity:1,total_price:40,unit_price:null,fees:0,shipping:0,platform:null,sale_date:null})}),event('completed'));
  await expect(page.getByTestId('assistant-card')).toHaveCount(1);
  const before = page.url();
  await button(page,'View item').click();
  await expect(page.getByRole('dialog')).toContainText('2 in stock');
  expect(page.url()).toBe(before);
  await button(page,'Back to chat').click();
  expect(routes).toEqual(['status','voice/session']);
  await button(page,'End call').click();
  await expect(page.getByTestId('assistant-card')).toHaveCount(1);
  await expect(button(page,'Review sale')).toBeVisible();
});

test('panned phone keyboard keeps the active call, draft text and newest response visible', async ({page}) => {
  await page.setViewportSize({width:390,height:664});
  const {routes} = await setup(page);
  await minimize(page);
  const field = page.getByRole('textbox',{name:'Message StockPilot'});
  await field.fill('Follow up after voice');
  await phoneViewport(page,328,336);
  await emit(page,input,output,complete);
  await insidePhone(field,button(page,'End call'),button(page,'Expand voice'),messages(page).getByText(output.delta));
  await page.setViewportSize({width:664,height:390});
  await phoneViewport(page,218,172);
  await insidePhone(field,button(page,'End call'),button(page,'Expand voice'),messages(page).getByText(output.delta));
  await field.press('Enter');
  expect(routes).toEqual(['status','voice/session']);
  await button(page,'End call').click();
  await expect(field).toHaveValue('Follow up after voice');
  await phoneViewport(page);
});

test('five minutes use one session and four renewals even when switching views', async ({page}) => {
  const {routes, now} = await setup(page,'five');
  await minimize(page);
  await expect(bar(page).getByRole('timer')).toHaveText('5:00');
  for (let n=1; n<=4; n++) {
    const renewal = page.waitForResponse(r => r.url().endsWith('/voice/renew'));
    await page.clock.setFixedTime(now + 60000*n - 19000);
    await renewal;
    await emit(page,{...input,delta:'Minute '+n},output,complete);
    await button(page,'Expand voice').click();
    await minimize(page);
  }
  await page.clock.setFixedTime(now+299000);
  await expect(bar(page).getByRole('timer')).toHaveText('0:01');
  await page.clock.setFixedTime(now+300000);
  await expect.poll(() => routes).toEqual(['status','voice/session',...Array(4).fill('voice/renew'),'voice/close']);
  await expect(messages(page).locator('[data-voice-turn]')).toHaveCount(4);
  expect(await page.evaluate(() => window.sim.track.stopped)).toBe(true);
});

test('changing datasets shuts down a minimized call and drops the demo transcript', async ({page}) => {
  const {routes} = await setup(page);
  await minimize(page);
  await emit(page,input,output,complete);
  await expect(messages(page)).toContainText(input.delta);
  await button(page, 'Exit demo').click();
  await expect.poll(() => routes).toContain('voice/close');
  await expect(bar(page)).toHaveCount(0);
  await expect(messages(page)).not.toContainText(input.delta);
  expect(await page.evaluate(() => window.sim.track.stopped)).toBe(true);
});
