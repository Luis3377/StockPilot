import { expect, test, type Page } from '@playwright/test';

test('offline example, explicit review and session-only state', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => requests.push(r.url()));
  await page.goto('/');
  await expect(page.getByText('Live voice off')).toBeVisible();
  await page.getByText('Try a local example').click();
  await expect(page.getByText('$45.98', { exact: true })).toBeVisible();
  await expect(page.getByText('30 × Electronics')).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText('Review draft').click();
  await expect(page.getByText('$45.98', { exact: true })).toHaveCount(0);
  await page.getByText('Confirm demo purchase').click();
  await expect(page.locator('.stock').filter({ hasText: 'Electronics' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.stock').filter({ hasText: 'Electronics' })).toHaveCount(0);
  expect(requests.every(url => url.startsWith('http://127.0.0.1:4187/') && !url.includes('/voice/session'))).toBe(true);
});

async function mockVoice(page: Page, delay = false) {
  await page.route('**/voice/status', r => r.fulfill({ json: { enabled: true } }));
  await page.route('**/voice/session', r => r.fulfill({ status: 201, json: { sdp: 'v=0 test' } }));
  await page.addInitScript(wait => {
    const track = { stop: () => document.body.dataset.stopped = 'yes' };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      if (wait) await new Promise(resolve => window.addEventListener('allow', resolve, { once: true }));
      return { getAudioTracks: () => [track], getTracks: () => [track] };
    } } });
    const channel = {
      send(data: string) {
        const msg = JSON.parse(data);
        if (msg.type === 'response.item.create') document.body.dataset.result = msg.item.output;
        if (msg.type === 'session.close') document.body.dataset.closed = 'yes';
      },
      readyState: 'open', close() {}, onmessage(_m: { data: string }) {},
    };
    function emit(data: unknown) { channel.onmessage({ data: JSON.stringify(data) }); }
    window.addEventListener('trial-loop', () => {
      for (let i = 1; i <= 4; i++) {
        const id = 'more-' + i;
        for (const type of ['response.created', 'response.output_item.done', 'response.completed']) {
          emit({ type: 'response.event', delegation_id: id, event: { type, response: { id },
            item: { type: 'function_call', name: 'inventory', call_id: id, arguments: '{}' } } });
        }
      }
    });
    Object.defineProperty(window, 'RTCPeerConnection', { value: class {
      iceGatheringState = 'complete';
      addTrack() {}
      close() {}
      localDescription = { sdp: 'v=0 offer' };
      createDataChannel() { return channel; }
      createOffer() { return this.localDescription; }
      setLocalDescription() {}
      setRemoteDescription() {
        emit({ type: 'session.started' });
        emit({ type: 'session.input_transcript.delta', delta: 'Sell two desk lamps' });
        const event = (type: string, item?: object) => emit({ type: 'response.event', delegation_id: 'd',
          event: { type: 'response.' + type, response: { id: 'r' }, item } });
        event('created');
        event('output_item.done', { type: 'function_call', name: 'sale', call_id: 'c',
          arguments: JSON.stringify({ sku: 'SP-0001', quantity: 2, amount: 25, basis: 'each', fees: 0, feePercent: 13, shipping: 0 }) });
        event('completed');
      }
    } });
  }, delay);
  await page.goto('/');
  await page.getByLabel('One-time trial pass').fill('a'.repeat(64));
  await page.getByText('Start paid test').click();
}

for (const action of ['tap', 'pagehide']) {
  test('simulated call stops on ' + action + ' and leaves the sale unsaved', async ({ page }) => {
    await mockVoice(page);
    await expect(page.getByText('Unsaved sale')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-result', /23.5/);
    await expect(page.getByText('Review draft')).toHaveCount(0);
    if (action === 'tap') await page.getByText('End call').click();
    else await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-closed', 'yes');
    await expect(page.getByText('× 6')).toBeVisible();
    await page.getByText('Review draft').click();
    await page.getByText('Confirm demo sale').click();
    await expect(page.getByText('× 6')).toHaveCount(0);
  });
}

test('ending before microphone permission is granted cancels startup', async ({ page }) => {
  let attempts = 0;
  page.on('request', r => { if (r.url().endsWith('/voice/session')) attempts++; });
  await mockVoice(page, true);
  await page.getByText('End call').click();
  await page.evaluate(() => window.dispatchEvent(new Event('allow')));
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes');
  expect(attempts).toEqual(0);
});

test('a simulated tool loop releases the microphone and keeps the draft for review', async ({ page }) => {
  await mockVoice(page);
  await expect(page.getByText('Unsaved sale')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('trial-loop')));
  await expect(page.getByRole('status')).toContainText('Tool limit reached');
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes');
  await expect(page.locator('body')).toHaveAttribute('data-closed', 'yes');
  await expect(page.getByText('Review draft')).toBeVisible();
  await expect(page.getByText('× 6')).toBeVisible();
});
