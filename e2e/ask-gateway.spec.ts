import { emit, simulateMedia } from './voiceMedia';
import { test as base, expect, type Page } from '@playwright/test';
import { createServer, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { handleGateway } from '../worker/src/gateway/handler';
import { accessJwt, completed, ENV, NOW, functionCall, harness, message, reasoning,
  sse, usage, type Harness } from '../worker/test/gatewayHelpers';
import { nav, onboard } from './helpers';

// One origin per test. Only the Access issuer, SQLite storage and upstream are fixtures.
// The browser uses its real fetch, including cancellation and incremental SSE delivery.
type Upstream = (input: Record<string, unknown>[], response: ServerResponse) => void;
const test = base.extend<{ voiceEnabled: boolean; gateway: Harness & { respond: Upstream; requests: string[]; origin: string } }>({
  voiceEnabled: false,
  gateway: async ({ voiceEnabled }, use) => {
    const h = harness({ ...ENV, APP_ORIGIN: '',
      ...(voiceEnabled && { AI_VOICE_DAY_MINUTES: '10', AI_VOICE_MONTH_MINUTES: '60' }) });
    const jwt = await accessJwt('tester@example.com');
    const requests: string[] = [];
    const fixture = Object.assign(h, { requests, origin: '', respond: (() => { throw Error('Unexpected upstream'); }) as Upstream });
    const errors: unknown[] = [];
    const server = createServer((req, res) => {
      const controller = new AbortController();
      res.on('close', () => { if (!res.writableEnded) controller.abort(); });
      async function serve() {
        const path = new URL(req.url!, origin).pathname;
        if (path === '/v1/responses') {
          const parts = [];
          for await (const chunk of req) parts.push(chunk);
          const body = JSON.parse(Buffer.concat(parts).toString());
          h.sent.push({ body });
          fixture.respond(body.input, res);
          return;
        }
        if (!path.startsWith('/api/ai/')) {
          const file = path === '/' ? '/index.html' : path;
          const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
          const data = await readFile('dist-ask-test' + file).catch(() => null);
          res.writeHead(data ? 200 : 404, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
          res.end(data);
          return;
        }
        requests.push(req.method + ' ' + path);
        const headers = new Headers();
        for (const key of ['origin', 'content-type', 'sec-fetch-site', 'x-stockpilot-consent', 'x-stockpilot-build']) {
          const value = req.headers[key];
          if (typeof value === 'string') headers.set(key, value);
        }
        headers.set('Cf-Access-Jwt-Assertion', jwt);
        const parts = [];
        for await (const chunk of req) parts.push(chunk);
        const response = await handleGateway(new Request(origin + path, { headers, method: req.method,
          body: parts.length ? Buffer.concat(parts).toString() : undefined, signal: controller.signal }), h.deps);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        const reader = response.body?.getReader();
        if (reader) {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            if (!res.destroyed) res.write(chunk.value);
          }
        }
        res.end();
      }
      serve().catch(error => { errors.push(error); res.destroy(); });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing loopback listener');
    const origin = 'http://127.0.0.1:' + addr.port;
    h.deps.provider = (body, signal) => fetch(origin + '/v1/responses', { method: 'POST', body, signal, redirect: 'error' });
    fixture.origin = origin;
    try { await use(fixture); } finally {
      server.close();
      server.closeAllConnections();
      await h.settle();
      expect(errors).toEqual([]);
    }
  },
  baseURL: async ({ gateway }, use) => { await use(gateway.origin); },
  page: async ({ page, baseURL }, use) => {
    const outside: string[] = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      outside.push(url.origin);
      return route.abort();
    });
    await use(page);
    expect(outside).toEqual([]);
  },
});

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const field = (p: Page) => p.getByLabel('Message StockPilot');
async function enter(p: Page) {
  await onboard(p, 'Reseller', true);
  await nav(p, 'Ask StockPilot');
  await p.getByRole('switch', { name: 'AI' }).click();
  await btn(p, 'Agree and use AI').click();
  await expect(p.getByRole('switch', { name: 'AI' })).toBeChecked();
}
async function send(p: Page, text: string) {
  await field(p).fill(text);
  await btn(p, 'Send message').click();
}
function stream(res: ServerResponse, events: object[]) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end(events.map(e => sse((e as { type: string }).type, e)).join(''));
}
const line = { name: 'Blue lamps', quantity: 2, total_cost: 40, unit_cost: null, category: null,
  condition: null, source: null, purchase_date: null };
const purchase = functionCall('propose_purchase', { items: [line, { ...line, name: 'Green lamps' }] }, 'p');

test('signed tool rounds, correction by ID, follow-up and consent withdrawal', async ({ page, gateway: g }) => {
  await enter(page);
  expect(g.requests).toEqual(['GET /api/ai/status', 'POST /api/ai/consent']);
  expect(g.sent).toHaveLength(0);
  g.respond = (input, res) => {
    switch (g.sent.length) {
      case 1: return stream(res, completed([reasoning(), purchase]));
      case 2: return stream(res, completed([message('Two drafts ready.')]));
      case 3: {
        const id = JSON.parse(String(input.find(i => i.call_id === 'p' && i.output)?.output)).drafts[1].draft_id;
        return stream(res, completed([functionCall('propose_change', { target: { kind: 'draft', id },
          changes: { ...line, name: null, quantity: null, total_cost: 27, total_price: null, unit_price: null,
            fees: null, shipping: null, platform: null, sale_date: null } }, 'fix')]));
      }
      default: return stream(res, completed([message('Corrected the second draft.', 'second')]));
    }
  };
  await send(page, 'Two blue and two green lamps for 40 per pair');
  const cards = page.getByTestId('assistant-card');
  await expect(cards).toHaveCount(2);
  await send(page, 'Actually the second pair was 27');
  await expect(cards.last()).toContainText('$27.00');
  await expect(cards.first()).toContainText('$40.00');
  expect(g.sent).toHaveLength(4);
  expect(g.sent[2].body).toMatchObject({ store: false, input: expect.arrayContaining([reasoning(), purchase, message('Two drafts ready.')]) });
  await page.getByRole('switch', { name: 'AI' }).click();
  await page.getByRole('switch', { name: 'AI' }).click();
  await btn(page, 'Withdraw consent').click();
  await expect(page.getByText(/Consent withdrawn/)).toBeVisible();
  expect((await (await g.request('GET', 'status')).json()).consent.given).toBeNull();
  expect(g.sent).toHaveLength(4);
});

test('streams partial text, Stop cancels the upstream and drops staged drafts', async ({ page, gateway: g }) => {
  let closed = false;
  g.respond = (_, res) => {
    if (g.sent.length === 1) return stream(res, completed([purchase]));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(sse('response.output_text.delta', { type: 'response.output_text.delta', delta: 'Halfway' }));
    res.on('close', () => { closed = true; });
  };
  await enter(page);
  await send(page, 'Draft both purchases');
  await expect(page.getByText('Halfway')).toBeVisible();
  await btn(page, 'Stop response').click();
  await expect(field(page)).toHaveValue('Draft both purchases');
  await expect.poll(() => closed).toBe(true);
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
  await expect.poll(() => g.logs.at(-1)?.outcome).toBe('client_closed');
});

test('invalid tool arguments come back as errors without creating drafts', async ({ page, gateway: g }) => {
  g.respond = (_, res) => stream(res, completed(g.sent.length === 1 ? [
    functionCall('propose_purchase', { items: [] }), functionCall('propose_sale', '{bad', 'bad'),
    functionCall('find_items', '[]', 'wrong-shape'),
  ] : [message('Please clarify.')]));
  await enter(page);
  await send(page, 'Add them.');
  await expect(page.getByText('Please clarify.')).toBeVisible();
  const results = (g.sent[1].body.input as { output: string }[]).slice(-3);
  expect(results.map(r => JSON.parse(r.output).error)).toEqual(['invalid', 'invalid', 'invalid']);
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
});

for (const reason of ['daily_allowance_used', 'monthly_allowance_used', 'paused', 'real_records_not_allowed', 'bad_signature']) {
  test('blocks before provider access · ' + reason, async ({ page, gateway: g }) => {
    await enter(page);
    if (reason === 'paused') {
      expect((await g.request('POST', 'admin/pause', { email: 'owner@example.com' })).ok).toBe(true);
    } else if (reason === 'daily_allowance_used') g.deps.config.limits.personDayMicros = 1;
    else if (reason === 'monthly_allowance_used') g.deps.config.limits.personMonthMicros = 1;
    else {
      if (reason === 'bad_signature') {
        g.respond = (_, res) => stream(res, completed([message('First answer.')]));
        await send(page, 'First question');
        await expect(page.getByText('First answer.')).toBeVisible();
      }
      await page.route('**/api/ai/chat', route => {
        const body = route.request().postDataJSON();
        if (reason === 'bad_signature') body.items[1].item.content[0].text = 'edited';
        else body.context.dataset = 'real'; // synthetic demo payload only
        return route.continue({ postData: JSON.stringify(body) });
      });
    }
    await send(page, 'Check totals');
    await expect(btn(page, 'Retry AI')).toBeVisible();
    expect(g.logs.at(-1)?.outcome).toContain(reason);
    expect(g.sent).toHaveLength(reason === 'bad_signature' ? 1 : 0);
    await expect(field(page)).toHaveValue('Check totals');
  });
}

test('a cut-off reply after a tool round publishes no partial text or cards', async ({ page, gateway: g }) => {
  g.respond = (_, res) => stream(res, g.sent.length === 1 ? completed([purchase]) : [
    { type: 'response.output_text.delta', delta: 'Truncated' },
    { type: 'response.incomplete', response: { output: [], usage: usage(), incomplete_details: { reason: 'max_output_tokens' } } },
  ]);
  await enter(page);
  await send(page, 'Add two');
  await expect(btn(page, 'Retry AI')).toBeVisible();
  await expect(page.getByText('Truncated')).toHaveCount(0);
  await expect(page.getByTestId('assistant-card')).toHaveCount(0);
  expect(g.logs.at(-1)?.outcome).toContain('incomplete');
});

test('gateway provider timeout settles the reservation and restores input', async ({ page, gateway: g }) => {
  test.setTimeout(95_000);
  g.respond = () => {}; // Leave the loopback request unanswered until the real Worker timer fires.
  await enter(page);
  await send(page, 'Still there?');
  await expect(btn(page, 'Retry AI')).toBeVisible({ timeout: 80_000 });
  await expect(field(page)).toHaveValue('Still there?');
  expect(g.logs.at(-1)).toMatchObject({ outcome: 'ai_timeout', costMicros: expect.any(Number) });
  expect(g.logs.at(-1)?.costMicros).toBe(g.logs.at(-1)?.reservedMicros);
  expect(g.sent).toHaveLength(1);
});

test('GW-01 · six quick questions can each use two tool rounds before the seventh is refused', async ({ page, gateway: g }) => {
  test.setTimeout(60_000);
  expect(ENV.AI_PERSON_TURNS_PER_MINUTE).toBe('6');
  expect(ENV.AI_PERSON_REQUESTS_PER_MINUTE).toBe('40');
  // The harness clock is fixed, so every reservation here falls in one minute.
  g.respond = (_, res) => {
    const n = g.sent.length;
    const item = n % 3 ? functionCall('find_items', { query: n % 3 === 1 ? 'lamp' : 'games', limit: 1 }, 'q' + n)
      : message('Finished question ' + n / 3, 'm' + n);
    stream(res, completed([item]));
  };
  await enter(page);
  for (let i = 1; i <= 6; i++) {
    await send(page, 'Look up both categories ' + i);
    await expect(page.getByText('Finished question ' + i, { exact: true })).toBeVisible();
  }
  await send(page, 'Seventh question');
  await expect(btn(page, 'Retry AI')).toBeVisible();
  expect(g.logs.at(-1)?.outcome).toBe('rate_limited');
  expect(g.sent).toHaveLength(18);
});

test.describe('voice with the real gateway and simulated media', () => {
  test.use({ voiceEnabled: true });
  async function start(page: Page) {
    await simulateMedia(page);
    await page.clock.setFixedTime(new Date(NOW));
    await enter(page);
    await btn(page, 'Talk to StockPilot').click();
    await expect(page.getByRole('dialog')).toContainText('10:00 left');
    await btn(page, 'Start voice call').click();
    await expect(btn(page, 'Mute')).toBeEnabled();
  }

  test('start, renew, hang up and show the remaining shared allowance', async ({ page, gateway: g }) => {
    await start(page);
    expect(g.live.created).toHaveLength(1);
    await emit(page, { type: 'session.input_transcript.delta', delta: 'A spoken question' });
    const renew = page.waitForResponse(r => r.url().endsWith('/voice/renew'));
    g.setNow(NOW + 41000);
    await page.clock.setFixedTime(new Date(NOW + 41000));
    expect((await renew).status()).toBe(200);
    const close = page.waitForResponse(r => r.url().endsWith('/voice/close'));
    await btn(page, 'End call').click();
    expect(await (await close).json()).toMatchObject({ usedSeconds: 41, chargedMicros: 41000 });
    expect(g.live.closed).toEqual(['sess_1']);
    await expect(page.getByRole('log')).toContainText('A spoken question');
    await btn(page, 'Talk to StockPilot').click();
    await expect(page.getByRole('dialog')).toContainText('9:19 left');
    expect(g.live.created).toHaveLength(1);
    expect(g.sent).toHaveLength(0);
  });

  test('an uncertain start consumes one block and stops the mic without an automatic retry', async ({ page, gateway: g }) => {
    g.live.answer = () => { throw Error('simulated connection loss'); };
    await simulateMedia(page);
    await enter(page);
    await btn(page, 'Talk to StockPilot').click();
    await btn(page, 'Start voice call').click();
    await expect(page.getByTestId('ask')).toContainText('Reload to check voice availability');
    expect(await page.evaluate(() => window.sim.track.stopped)).toBe(true);
    expect(g.live.created).toHaveLength(1);
    expect(g.core.report(g.deps.config.limits, NOW)).toMatchObject({ total: { spentMicros: 60000, reservedMicros: 0 } });
    await expect(btn(page, 'Talk to StockPilot')).toHaveCount(0);
  });

  test('unconfirmed close stops audio, disables another call and leaves text available', async ({ page, gateway: g }) => {
    g.live.closeOutcome = () => 'unknown';
    await start(page);
    const close = page.waitForResponse(r => r.url().endsWith('/voice/close'));
    await btn(page, 'End call').click();
    expect((await close).status()).toBe(202);
    await expect(page.getByTestId('ask')).toContainText('still confirming');
    expect(await page.evaluate(() => window.sim.track.stopped)).toBe(true);
    await expect(btn(page, 'Talk to StockPilot')).toHaveCount(0);
    g.respond = (_, res) => stream(res, completed([message('Text still available')]));
    await send(page, 'What is left?');
    await expect(page.getByRole('log')).toContainText('Text still available');
    expect(g.live.created).toHaveLength(1);
  });
});

test('100 purchases in four signed rounds fit the shipped gateway limits and stay unsaved', async ({ page, gateway: g }) => {
  const lines = Array.from({ length:100 }, (_, i) => ({ ...line, name:'Box ' + (i+1), quantity:1, total_cost:i+1 }));
  const outputs: number[] = [];
  g.respond = (input, res) => {
    const round = g.sent.length - 1;
    if (round) {
      const reply = JSON.parse(String(input.at(-1)?.output ?? '{}'));
      outputs.push(reply.drafts?.length ?? -1);
    }
    if (round >= 4) return stream(res, completed([message('Check all 100 drafts.')]));
    const items = lines.slice(round * 25, (round+1) * 25);
    // Budget the synthetic provider at the full per-response ceiling, including reasoning.
    stream(res, completed([functionCall('propose_purchase', { items }, 'batch' + round)], usage(12000, 1500)));
  };
  await enter(page);
  await send(page, 'Draft each purchase separately.\n' + lines.map(l => l.name + ' x1 $' + l.total_cost).join('\n'));
  await expect(btn(page,'Review all 100 new items')).toBeVisible();
  expect(outputs).toEqual([25,25,25,25]);
  expect(g.sent).toHaveLength(5);
  for (const req of g.sent) expect(req.body).toMatchObject({ max_output_tokens:1500, store:false });
  await btn(page,'Review all 100 new items').click();
  const rows = page.getByTestId('bulk-line');
  await expect(rows).toHaveCount(100);
  await expect(rows.last().getByLabel('Item name')).toHaveValue('Box 100');
  await btn(page,'Cancel').click();
  await expect(page.getByTestId('assistant-card')).toHaveCount(100);
});
