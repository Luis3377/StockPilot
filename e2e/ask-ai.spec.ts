import { readFileSync, readdirSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { answer, mockStatus, requestTools } from '../src/ai/assistant/mock';
import { ASK_TEST_PORT } from '../playwright.config';
import { nav, noHorizontalOverflow, onboard } from './helpers';
import { insidePhone, phoneViewport } from './phoneViewport';

test.use({ baseURL: 'http://localhost:' + ASK_TEST_PORT + '/' });

const chat = (page: Page) => page.getByTestId('ask');
const field = (page: Page) => chat(page).getByLabel('Message StockPilot');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const post = async (page: Page, text: string) => {
  await field(page).fill(text);
  await button(page, 'Send message').click();
};
const line = { name: 'Blue lamps', quantity: 2, total_cost: 40, unit_cost: null, category: 'Lighting',
  condition: 'New', source: null, purchase_date: null };
const change = { name: null, quantity: null, total_cost: null, unit_cost: null, category: null, condition: null,
  source: null, purchase_date: null, total_price: null, unit_price: null, fees: null, shipping: null, platform: null, sale_date: null };

type RequestBody = { turnId: string; items: { type: string; output?: string; content?: string }[] };
type Handler = (body: RequestBody, index: number, route: Route) => string | Promise<void>;
async function setup(page: Page, handle: Handler, demo = true, enabled = true) {
  const requests: string[] = [], bodies: RequestBody[] = [];
  let given: string | null = null;
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.host !== 'localhost:' + ASK_TEST_PORT) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const path = url.pathname.slice('/api/ai/'.length);
    requests.push(req.method() + ' ' + path);
    expect(req.headers()['x-stockpilot-build']).toBeTruthy();
    if (path === 'status') return route.fulfill({ json: { ...mockStatus, enabled, consent: { ...mockStatus.consent, given } } });
    if (path === 'consent') {
      given = req.method() === 'DELETE' ? null : req.postDataJSON().version;
      return route.fulfill({ json: { given } });
    }
    expect(path).toBe('chat');
    expect(given).toBe(mockStatus.consent.required);
    expect(req.headers()['x-stockpilot-consent']).toBe(given);
    const body = req.postDataJSON();
    expect(body.context.dataset).toBe('demo');
    bodies.push(body);
    const reply = handle(body, bodies.length, route);
    if (typeof reply === 'string') return route.fulfill({ contentType: 'text/event-stream', body: reply });
    await reply;
  });
  await onboard(page, 'Reseller', demo);
  await nav(page, 'Ask StockPilot');
  await expect(chat(page)).toBeVisible();
  return { requests, bodies };
}
async function agree(page: Page) {
  await page.getByRole('switch', { name: 'AI' }).click();
  await button(page, 'Agree and use AI').click();
  await expect(page.getByRole('switch', { name: 'AI' })).toBeChecked();
}
const output = (b: RequestBody) => JSON.parse(b.items.at(-1)!.output!);

test('public and beta builds exclude the gateway and proposal tools', () => {
  for (const dir of ['dist', 'dist-beta-test', 'dist-ask-test']) {
    const root = dir + '/assets/';
    const js = readdirSync(root).filter(n => n.endsWith('.js')).map(n => readFileSync(root + n, 'utf8'));
    for (const marker of ['X-StockPilot-Consent', '/api/ai/', 'propose_purchase', 'Agree and use AI', 'stockpilot.ask.demo.text.v1', 'Start voice call']) {
      expect(js.some(s => s.includes(marker)), dir + ' ' + marker).toBe(dir === 'dist-ask-test');
    }
  }
});

test('consent precedes chat, local turns stay local, corrections follow the draft ID and review is explicit', async ({ page }) => {
  const { bodies, requests } = await setup(page, (b, index) => {
    switch (index) {
      case 1: return requestTools({ call_id: 'c1', name: 'propose_purchase',
        arguments: { items: [line, { ...line, name: 'Green lamps' }] } });
      case 2: return answer('Review the two purchases.');
      case 3: {
        const result = b.items.find(i => i.output)!;
        const id = JSON.parse(result.output!).drafts[1].draft_id;
        return requestTools({ call_id: 'c2', name: 'propose_change', arguments: {
          target: { kind: 'draft', id }, changes: { ...change, total_cost: 27 } } });
      }
      default: return answer('Changed the green draft.');
    }
  });
  await page.getByRole('switch', { name: 'AI' }).click();
  await button(page, 'Keep local answers').click();
  await post(page, 'How many items do I have?');
  await expect(field(page)).toHaveValue('');
  expect(requests).toEqual(['GET status']);
  await agree(page);
  await post(page, 'Blue and green lamps. Two of each, $40 per pair.');
  const cards = page.getByTestId('assistant-card');
  await expect(cards).toHaveCount(2);
  expect(requests).toEqual(['GET status', 'POST consent', 'POST chat', 'POST chat']);
  expect(bodies[0].items).toHaveLength(1);
  expect(bodies[0].turnId).toBe(bodies[1].turnId);
  await nav(page, 'Inventory');
  await expect(page.getByText('Blue lamps')).toHaveCount(0);
  await nav(page, 'Ask StockPilot');
  await expect(cards).toHaveCount(2);
  await expect(page.getByRole('switch', { name: 'AI' })).toBeChecked();
  await post(page, 'Actually the green ones were $27 total.');
  await expect(cards.last()).toContainText('$27.00');
  await expect(cards.first()).toContainText('$40.00');
  expect(bodies[2].turnId).not.toBe(bodies[1].turnId);
  await noHorizontalOverflow(page);
  await cards.last().getByRole('button', { name: 'Review item' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Item name')).toHaveValue('Green lamps');
  await expect(dialog.getByLabel('Category')).toHaveValue('Lighting');
  await expect(dialog.getByLabel('Cost per item')).toHaveValue('13.5');
  await button(page, 'Add item').click();
  await expect(cards).toHaveCount(1);
  await nav(page, 'Inventory');
  await expect(page.getByText('Green lamps').first()).toBeVisible();
  await expect(page.getByText('Blue lamps')).toHaveCount(0);
});

test('look up IDs, prefill existing edit forms and a new sale without silent saves', async ({ page }) => {
  let itemId = '';
  await setup(page, (b, index) => {
    if (index === 1) return requestTools({ name: 'find_items', arguments: { query: 'Nike Dunk', limit: 1 }, call_id: 'look' });
    if (index === 2) {
      itemId = output(b).items[0].item_id;
      return requestTools({ name: 'get_item', arguments: { item_id: itemId }, call_id: 'lookup' });
    }
    if (index === 3) {
      const saleId = output(b).recent_sales[0].sale_id;
      return requestTools(
        { name: 'propose_change', call_id: 'item', arguments: { target: { kind: 'item', id: itemId }, changes: { ...change, name: 'Corrected Nike' } } },
        { name: 'propose_change', call_id: 'sale', arguments: { target: { kind: 'sale', id: saleId }, changes: { ...change, fees: 10 } } },
        { name: 'propose_sale', call_id: 'new', arguments: { item_id: itemId, quantity: 1, total_price: 140, unit_price: null,
          fees: 5, shipping: 3, platform: null, sale_date: null } });
    }
    return answer('Check the drafts.');
  });
  await agree(page);
  await post(page, 'Rename Nike Dunk, correct my old fees to $10 and draft a sale at $140.');
  await expect(page.getByTestId('assistant-card')).toHaveCount(3);
  const dialog = page.getByRole('dialog');
  for (const [label, fieldName, value] of [['Edit item', 'Item name', 'Corrected Nike'], ['Edit sale', 'Marketplace fees', '10'],
    ['Review sale', 'Sale price', '140.00']]) {
    await button(page, label).click();
    await expect(dialog.getByLabel(fieldName).first()).toHaveValue(value);
    await button(page, 'Cancel').click();
    await button(page, 'Discard').last().click();
    await expect(dialog).toHaveCount(0);
  }
  await nav(page, 'Inventory');
  await expect(page.getByText('Corrected Nike')).toHaveCount(0);
  await expect(page.getByText(/Nike Dunk/).first()).toBeVisible();
});

test('Stop cancels outstanding work, keeps input and drops all partial drafts', async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const { bodies } = await setup(page, (_, index, route) => index === 1 ?
    requestTools({ name: 'propose_purchase', arguments: { items: [line] }, call_id: 'c' }) :
    hold.then(() => route.fulfill({ contentType: 'text/event-stream', body: answer('Stale') })));
  await agree(page);
  await post(page, 'Two blue lamps for $40 total');
  await expect.poll(() => bodies.length).toBe(2);
  await button(page, 'Stop response').click();
  release();
  await expect(chat(page)).toContainText('Stopped.');
  await expect(field(page)).toHaveValue('Two blue lamps for $40 total');
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
  await expect(chat(page)).not.toContainText('Stale');
  expect(bodies).toHaveLength(2);
  await page.getByRole('switch', { name: 'AI' }).click();
  await page.getByRole('switch', { name: 'AI' }).click();
  await button(page, 'Withdraw consent').click();
  await expect(chat(page)).toContainText('Consent withdrawn');
});

test('budget refusal keeps local Ask working without replaying a message', async ({ page }) => {
  const { bodies } = await setup(page, (_, __, route) => route.fulfill({ status: 429, json: { error: { code: 'daily_allowance_used' } } }));
  await agree(page);
  await post(page, 'How many items do I have?');
  await expect(chat(page)).toContainText('Local answers are on');
  await button(page, 'Send message').click();
  await expect(field(page)).toHaveValue('');
  await expect(chat(page).getByRole('log')).toContainText('How many items');
  expect(bodies).toHaveLength(1);
});

test('real inventory makes no gateway request', async ({ page }) => {
  const { requests } = await setup(page, () => answer('Unexpected'), false);
  await post(page, 'How many items do I have?');
  await expect(field(page)).toHaveValue('');
  expect(requests).toEqual([]);
  await expect(page.getByRole('switch', { name: 'AI' })).toHaveCount(0);
});

test('paused demo uses local answers', async ({ page }) => {
  const { requests } = await setup(page, () => answer('Unexpected'), true, false);
  await expect(chat(page)).toContainText('AI unavailable');
  await post(page, 'How many items do I have?');
  await expect(field(page)).toHaveValue('');
  expect(requests).toEqual(['GET status']);
});

test('two AI replies stay above the panned phone keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 390, height: 664 });
  await setup(page, () => answer('Short reply'));
  await agree(page);
  await post(page, 'First question');
  await expect(field(page)).toHaveValue('');
  await post(page, 'Follow-up');
  await expect(field(page)).toHaveValue('');
  await field(page).focus();
  await phoneViewport(page, 328, 336);
  const controls = [field(page), button(page, 'Send message'), chat(page).locator('[data-reply]').last()];
  await insidePhone(...controls);
  await field(page).fill('I bought two lamps\nfor $40 total\nyesterday');
  await phoneViewport(page, 328, 150, true);
  await insidePhone(...controls);
  await page.setViewportSize({ width: 664, height: 390 });
  await phoneViewport(page, 218, 172);
  await insidePhone(...controls);
  await noHorizontalOverflow(page);
});

test('a change of dataset drops AI history, unsaved cards and input', async ({ page }) => {
  const { bodies } = await setup(page, (_, index) => index === 1 ?
    requestTools({ name: 'propose_purchase', arguments: { items: [line] }, call_id: 'line' }) :
    answer('Demo draft ready.'));
  await agree(page);
  await post(page, 'Two blue lamps for $40 total');
  await expect(page.getByTestId('assistant-card')).toHaveCount(1);
  await field(page).fill('A private follow-up');
  await button(page, 'Exit demo').click();
  await expect(chat(page).getByRole('log')).toBeEmpty();
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
  await post(page, 'How many items do I have?');
  await expect(field(page)).toHaveValue('');
  expect(bodies).toHaveLength(2);
});

test('a new chat drops previous protocol state and requires an explicit switch back to AI', async ({ page }) => {
  const { bodies } = await setup(page, () => answer('Answered.'));
  await agree(page);
  await post(page, 'First question');
  await expect(field(page)).toHaveValue('');
  await button(page, 'Start over with a new chat').click();
  await expect(chat(page).getByRole('log')).toBeEmpty();
  await page.getByRole('switch', { name: 'AI' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on AI', exact: true }).click();
  await post(page, 'New question');
  await expect(field(page)).toHaveValue('');
  expect(bodies[1].items).toEqual([{ role: 'user', type: 'message', content: 'New question' }]);
});

test('a partial reply is visible before the final state arrives', async ({ page }) => {
  const full = answer('Streaming now');
  const split = full.indexOf('event: state');
  await page.addInitScript(({ first, last }) => {
    const normal = window.fetch;
    window.fetch = async (url, init) => {
      if (url !== '/api/ai/chat') return normal(url, init);
      const encoder = new TextEncoder();
      return new Response(new ReadableStream({
        start(c) {
          c.enqueue(encoder.encode(first));
          window.addEventListener('mock-finish', () => {
            c.enqueue(encoder.encode(last));
            c.close();
          }, { once: true });
        },
      }), { headers: { 'Content-Type': 'text/event-stream' } });
    };
  }, { first: full.slice(0, split), last: full.slice(split) });
  await setup(page, () => answer('Unexpected'));
  await agree(page);
  await post(page, 'Show an answer.');
  await expect(chat(page).getByRole('log')).toContainText('Streaming now');
  await expect(button(page, 'Stop response')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('mock-finish')));
  await expect(button(page, 'Send message')).toBeVisible();
  await expect(chat(page).getByRole('log')).toContainText('Streaming now');
});

test('the gateway receives full stock counts when only one sample row was requested', async ({ page }) => {
  const { bodies } = await setup(page, (b, index) => {
    if (index === 1) return requestTools({ name: 'find_items', call_id: 'stock', arguments: { query: '*', limit: 1 } });
    return answer('Units on hand: ' + output(b).units_in_stock);
  });
  await agree(page);
  await post(page, 'How many units do I have?');
  await expect(field(page)).toHaveValue('');
  await expect.poll(() => bodies.length).toBeGreaterThanOrEqual(2);
  const result = output(bodies[1]);
  expect(result.items).toHaveLength(1);
  expect(result.truncated).toBe(true);
  expect(result.units_in_stock).toBeGreaterThan(result.items[0].quantity);
  await expect(chat(page).getByRole('log')).toContainText('Units on hand: ' + result.units_in_stock);
});

test('shows unknown sale costs and blocks only the excess draft until stock is freed', async ({ page }) => {
  await setup(page, (b, index) => {
    if (index === 1) return requestTools({ name: 'find_items', arguments: { query: 'dunks', limit: 1 }, call_id: 'look' });
    if (index === 2) {
      const { item_id, quantity } = output(b).items[0];
      const sale = { item_id, quantity, total_price: 180, unit_price: null, fees: null, shipping: null, platform: null, sale_date: null };
      return requestTools({ name: 'propose_sale', call_id: 'all', arguments: sale },
        { name: 'propose_sale', call_id: 'extra', arguments: { ...sale, quantity: 1, fees: 0, shipping: 0 } });
    }
    expect(output(b).stock_warnings[0].over_by).toBe(1);
    return answer('Check the drafts.');
  });
  await agree(page);
  await post(page, 'Draft a sale of all my Dunks and one extra.');
  const cards = page.getByTestId('assistant-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Profit assumes zero for fees and shipping');
  await expect(cards.last()).not.toContainText('assumes zero');
  await expect(cards.last().getByRole('alert')).toContainText('Reduce or discard');
  await expect(button(page, 'Review sale').first()).toBeEnabled();
  await expect(button(page, 'Review sale').last()).toBeDisabled();
  await noHorizontalOverflow(page);
  await cards.first().getByRole('button', { name: 'Discard' }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole('alert')).toHaveCount(0);
  await expect(button(page, 'Review sale')).toBeEnabled();
});

test('formatted replies allow only safe links, copy, editable retry and suggested questions', async ({ page, isMobile }) => {
  const text = ['**Top earners**', '- Lamp', '- Clock', '1. First', '2. Second',
    '| Item | Profit |', '| --- | ---: |', '| Lamp | **$5** |', '[Details](https://example.com/item)',
    '[Unsafe](javascript:alert(1)) <img src=x onerror=alert(1)>'].join('\n');
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (value: string) => { document.title = value; } },
  }));
  if (isMobile) await page.setViewportSize({ width: 390, height: 664 });
  const { bodies } = await setup(page, () => answer(text));
  await agree(page);
  await post(page, 'Show earnings');
  const log = chat(page).getByRole('log');
  await expect(log.locator('strong').first()).toHaveText('Top earners');
  await expect(log.getByRole('listitem')).toHaveCount(4);
  await expect(log.getByRole('table').getByRole('cell').last()).toHaveText('$5');
  await expect(log.getByRole('link')).toHaveCount(1);
  await expect(log.getByRole('link')).toHaveAttribute('href', 'https://example.com/item');
  await expect(log.locator('img, script')).toHaveCount(0);
  await expect(log).toContainText('<img');
  if (isMobile) {
    const region = await chat(page).getByRole('region', { name: 'Chat and drafts' }).boundingBox();
    expect(region!.height / 664).toBeGreaterThan(.55);
    expect((await page.getByTestId('demo-banner').boundingBox())!.height).toBeLessThan(40);
    await expect(chat(page).getByText(/Try “I bought/)).toHaveCount(0);
  }
  await button(page, 'Copy reply').click();
  await expect(page).toHaveTitle(/Top earners/);
  await button(page, 'Retry').click();
  await expect(field(page)).toHaveValue('Show earnings');
  await field(page).fill('');
  await button(page, 'Compare with last month').click();
  await expect(field(page)).toHaveValue('Compare with last month');
  expect(bodies).toHaveLength(1);
  await noHorizontalOverflow(page);
});

test('first mic use needs disclosure and a second tap before recognition starts', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: class {
      start() { document.title = 'recognition started'; }
      abort() {}
    } });
  });
  await setup(page, () => answer('OK'));
  await button(page, 'Dictate a message').click();
  await expect(page.getByRole('dialog')).toContainText('may send speech');
  await expect(page).not.toHaveTitle('recognition started');
  await button(page, 'Start dictation').click();
  await expect(page).toHaveTitle('recognition started');
});

test('local reset wording, tool progress and readable draft dates', async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await setup(page, (_, n, route) => n === 1 ? requestTools({ name: 'propose_purchase', call_id: 'draft',
    arguments: { items: [{ ...line, purchase_date: '2026-01-02' }] } }) :
    wait.then(() => route.fulfill({ contentType: 'text/event-stream', body: answer('Please review.') })));
  await page.getByRole('switch', { name: 'AI' }).click();
  await expect(page.getByRole('dialog')).toContainText('your local time');
  await expect(page.getByRole('dialog')).not.toContainText('UTC');
  await button(page, 'Agree and use AI').click();
  await post(page, 'Draft a lamp purchase');
  await expect(page.getByText('Preparing a draft…')).toBeVisible();
  release();
  await expect(page.getByTestId('assistant-card')).toContainText('Jan 2, 2026');
});

test('history survives reload on this device without replaying tool data, and supports rename, delete and clear', async ({ page }) => {
  const { bodies } = await setup(page, (_, n) => n === 1 ?
    requestTools({ name: 'find_items', call_id: 'private-tool-id', arguments: { query: 'dunks', limit: 1 } })
    : answer(n === 2 ? 'First saved reply' : 'New conversation reply'));
  await agree(page);
  await post(page, 'First saved question');
  await expect(page.getByText('First saved reply')).toBeVisible();
  const saved = () => page.evaluate(() => localStorage.getItem('stockpilot.ask.demo.text.v1'));
  expect(await saved()).toContain('First saved reply');
  expect(await saved()).not.toMatch(/server_item|private-tool-id|fixture-signature|encrypted_content|Nike Dunk/);
  await page.reload();
  await button(page, 'Chat history').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^First saved question/ }).click();
  await expect(dialog).toContainText('First saved reply');
  await button(page, 'All chats').click();
  await button(page, 'Rename First saved question').click();
  await dialog.getByLabel('Chat name').fill('Monthly sales');
  await button(page, 'Save name').click();
  await expect(dialog).toContainText('Monthly sales');
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'AI' }).click();
  await button(page, 'Turn on AI').click();
  await post(page, 'Second saved question');
  await expect(page.getByText('New conversation reply')).toBeVisible();
  expect(bodies.at(-1)!.items).toHaveLength(1);
  await button(page, 'Chat history').click();
  await button(page, 'Delete Monthly sales').click();
  await button(page, 'Delete chat').click();
  await expect(dialog).not.toContainText('Monthly sales');
  await expect(dialog).toContainText('Second saved question');
  await button(page, 'Clear all').click();
  await button(page, 'Cancel').click();
  await expect(dialog).toContainText('Second saved question');
  await button(page, 'Clear all').click();
  await button(page, 'Clear all chats').click();
  await expect(dialog).toContainText('No saved chats yet.');
  expect(await saved()).toBeNull();
  await page.keyboard.press('Escape');
  await expect(chat(page).getByRole('log')).toBeEmpty();
  expect(bodies).toHaveLength(3);
});

test('unavailable local storage keeps the answer and warns without repeating a request', async ({ page }) => {
  const { bodies } = await setup(page, () => answer('Read this here'));
  await agree(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'stockpilot.ask.demo.text.v1') throw Error('storage full');
      write.call(this, key, value);
    };
  });
  await post(page, 'One question');
  await expect(page.getByText('Read this here')).toBeVisible();
  await expect(chat(page)).toContainText('couldn’t be saved');
  expect(bodies).toHaveLength(1);
});

test('CO-01 and CH-02 disclose retention and erase saved chats even with no real stock', async ({ page }) => {
  await setup(page, () => answer('Saved reply'));
  await page.getByRole('switch', { name: 'AI' }).click();
  await expect(page.getByRole('dialog')).toContainText('up to 30 days to check for misuse');
  await button(page, 'Agree and use AI').click();
  await post(page, 'Saved question');
  await expect(page.getByText('Saved reply')).toBeVisible();
  await button(page, 'Exit demo').click();
  await nav(page, 'Settings');
  const saved = () => page.evaluate(() => localStorage.getItem('stockpilot.ask.demo.text.v1'));
  await button(page, 'Erase all data').click();
  const confirm = page.getByTestId('confirm-dialog');
  await expect(confirm).toContainText('saved AI chats');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  expect(await saved()).toContain('Saved question');
  await button(page, 'Erase all data').click();
  await confirm.getByRole('textbox').fill('DELETE');
  await button(page, 'Erase everything').click();
  await expect.poll(saved).toBeNull();
  await page.reload();
  expect(await saved()).toBeNull();
});
