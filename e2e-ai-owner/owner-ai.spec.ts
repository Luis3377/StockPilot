// The owner-only AI test build, with its Worker's answers mocked. Checks that it says what it is,
// sends AI requests only to its own address, and explains the new safeguards (emergency pause,
// monthly allowance per code, busy minute) while everything else keeps working.

import { expect, test, type Page, type Route } from '@playwright/test';
import { nav, onboard, solidPng } from '../e2e/helpers';

const CODE = 'SP-OWNER-OWNER-OWNER-OWNER';
const CODE_KEY = 'stockpilot-scan-invite-code';

type Reply = { status?: number; json: unknown };
const fail = (status: number, code: string, message: string): Reply => ({ status, json: { error: { code, message } } });
const scanned: Reply = {
  json: {
    ok: true,
    result: { status: 'identified', name: 'Brass desk lamp', brand: null, model: null, category: 'Lighting', description: 'A brass desk lamp with a green shade.', condition: 'good', condition_notes: null, confidence: 'medium', notes: null },
    model: { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6' },
    scansLeftToday: 24,
  },
};

/** Answers this build's own /v1/* (same address as the app) and records every request anywhere else. */
async function mockOwnWorker(page: Page, replies: { scan?: Reply[]; assistant?: Reply[] }) {
  const sent: { path: string; auth?: string }[] = [];
  const elsewhere: string[] = [];
  await page.route('**/*', async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.host !== 'localhost:4177') {
      elsewhere.push(url.href);
      return route.abort();
    }
    if (!url.pathname.startsWith('/v1/')) return route.fallback();
    const auth = (await route.request().allHeaders()).authorization;
    sent.push({ path: url.pathname, auth });
    const list = url.pathname === '/v1/scan' ? replies.scan : url.pathname === '/v1/assistant' ? replies.assistant : undefined;
    const n = sent.filter((s) => s.path === url.pathname).length;
    const reply = url.pathname === '/v1/status'
      ? { json: { ok: true, label: 'Owner', scansLeftToday: 25, dailyLimit: 25, expiresAt: Date.UTC(2031, 0, 1) } }
      : list?.[Math.min(n - 1, list.length - 1)] ?? fail(404, 'not_found', 'Not found');
    await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.json) });
  });
  return { sent, elsewhere };
}

async function startScan(page: Page) {
  await nav(page, 'Inventory');
  await page.getByRole('button', { name: 'Scan with AI' }).first().click();
  const dialog = page.getByTestId('item-form');
  await dialog.getByTestId('scan-upload-input').setInputFiles({ name: 'lamp.png', mimeType: 'image/png', buffer: await solidPng(page, '#aa8833') });
  await expect(dialog.getByTestId('scan-panel').getByRole('img', { name: 'Photo to scan' })).toBeVisible();
  return dialog;
}

test('says it is the owner AI test, not the beta, and its scans go only to its own address', async ({ page }) => {
  const api = await mockOwnWorker(page, { scan: [scanned] });
  await onboard(page, 'Reseller');
  await expect(page.getByTestId('ai-owner-badge').first()).toHaveText('AI test');
  await expect(page.getByTestId('beta-badge')).toHaveCount(0);
  await page.evaluate(([key, code]) => localStorage.setItem(key, code), [CODE_KEY, CODE]);

  const dialog = await startScan(page);
  await dialog.getByRole('button', { name: 'Analyze photo' }).click();
  await expect(dialog.getByLabel('Item name')).toHaveValue('Brass desk lamp');
  // Money and quantity are never filled by AI.
  await expect(dialog.getByLabel('Cost per item')).toHaveValue('');
  expect(api.sent).toEqual([{ path: '/v1/scan', auth: `Bearer ${CODE}` }]);
  expect(api.elsewhere).toEqual([]);

  await dialog.getByLabel('Cost per item').fill('8');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeHidden();
  await nav(page, 'Settings');
  await expect(page.getByText('Owner AI test')).toBeVisible();
});

test('an emergency pause and a used-up allowance explain themselves; manual entry still works', async ({ page }) => {
  await mockOwnWorker(page, {
    scan: [
      fail(503, 'paused', 'AI features are switched off for now. Enter the details yourself; everything else works as usual.'),
      fail(429, 'code_monthly_budget', 'You’ve used this month’s AI allowance for your code. It renews on the 1st (UTC).'),
    ],
  });
  await onboard(page, 'Reseller');
  await page.evaluate(([key, code]) => localStorage.setItem(key, code), [CODE_KEY, CODE]);
  const dialog = await startScan(page);
  await dialog.getByRole('button', { name: 'Analyze photo' }).click();
  const error = dialog.getByTestId('scan-error');
  await expect(error).toContainText('AI features are switched off for now.');
  await expect(error.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), CODE_KEY)).toBe(CODE);

  await dialog.getByTestId('scan-upload-input').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: await solidPng(page, '#335577') });
  await dialog.getByRole('button', { name: 'Analyze photo' }).click();
  await expect(error).toContainText('You’ve used this month’s AI allowance for your code.');
  await error.getByRole('button', { name: 'Enter details manually' }).click();
  await dialog.getByLabel('Item name').fill('Typed by hand');
  await dialog.getByLabel('Cost per item').fill('4');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Typed by hand').first()).toBeVisible();
});

test('a busy minute can be retried', async ({ page }) => {
  const api = await mockOwnWorker(page, {
    scan: [fail(429, 'global_rate_limited', 'Lots of people are scanning right now. Wait a minute and try again.'), scanned],
  });
  await onboard(page, 'Reseller');
  await page.evaluate(([key, code]) => localStorage.setItem(key, code), [CODE_KEY, CODE]);
  const dialog = await startScan(page);
  await dialog.getByRole('button', { name: 'Analyze photo' }).click();
  const error = dialog.getByTestId('scan-error');
  await expect(error).toContainText('Wait a minute and try again.');
  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog.getByLabel('Item name')).toHaveValue('Brass desk lamp');
  expect(api.sent.filter((s) => s.path === '/v1/scan')).toHaveLength(2);
});

test('Explain with AI: a paused service leaves the verified answer as it was', async ({ page }) => {
  const api = await mockOwnWorker(page, { assistant: [fail(503, 'paused', 'AI answers are switched off for now. The verified calculation is unchanged.')] });
  await onboard(page, 'Reseller', true);
  await page.evaluate(([key, code]) => localStorage.setItem(key, code), [CODE_KEY, CODE]);
  await nav(page, 'Smart Insights');
  const assistant = page.getByTestId('assistant');
  await assistant.getByLabel('Ask a question').fill('How much profit have I made this year?');
  await assistant.getByRole('button', { name: 'Ask', exact: true }).click();
  const answer = assistant.getByTestId('assistant-answer').last();
  const before = await answer.innerText();
  await answer.getByRole('button', { name: 'Explain with AI' }).click();
  await answer.getByTestId('ai-explain-send').click();
  await expect(answer.getByTestId('ai-explain-error')).toContainText('AI answers are switched off for now. The verified calculation is unchanged.');
  expect((await answer.innerText()).startsWith(before.split('\n')[0])).toBe(true);
  expect(api.sent.map((s) => s.path)).toEqual(['/v1/assistant']);
  expect(api.elsewhere).toEqual([]);
});

test('the AI account out of credit or at its spending limit: said plainly, no "Try again", manual entry works', async ({ page }) => {
  const api = await mockOwnWorker(page, {
    scan: [fail(503, 'ai_account_limit', 'AI scanning is paused: StockPilot’s AI account has reached its spending limit or run out of credit. Enter the details yourself; everything else works as usual.')],
  });
  await onboard(page, 'Reseller');
  await page.evaluate(([key, code]) => localStorage.setItem(key, code), [CODE_KEY, CODE]);
  const dialog = await startScan(page);
  await dialog.getByRole('button', { name: 'Analyze photo' }).click();
  const error = dialog.getByTestId('scan-error');
  await expect(error).toContainText('has reached its spending limit or run out of credit');
  await expect(error.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  // The invite code is fine: it's kept.
  expect(await page.evaluate((key) => localStorage.getItem(key), CODE_KEY)).toBe(CODE);
  await error.getByRole('button', { name: 'Enter details manually' }).click();
  await dialog.getByLabel('Item name').fill('Entered while AI is paused');
  await dialog.getByLabel('Cost per item').fill('5');
  await dialog.getByRole('button', { name: 'Add item' }).click();
  await expect(dialog).toBeHidden();
  expect(api.sent.filter((s) => s.path === '/v1/scan')).toHaveLength(1);
  expect(api.elsewhere).toEqual([]);
});
