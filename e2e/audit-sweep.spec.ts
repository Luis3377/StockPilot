// Every screen, in every mode: a QA sweep (December 2026).
//
// Restores a realistic sample business (e2e/fixtures/sampleBusiness.ts: items, sales, bulk lots,
// Max Bid plans, sources, a trip, logged time, eBay reports, a closed month, reserves) and opens
// every route, including record pages, in Reseller, Collector and Small business mode, plus the
// empty screens of a new user and dark mode. On each screen it checks for:
//   - JavaScript errors (uncaught exceptions and console errors),
//   - a page that didn't render (no heading) or fell through to "not found",
//   - WCAG 2.1 A/AA violations (axe),
//   - sideways scrolling.
// A screenshot of each screen is saved under test-results/sweep/ for visual review.

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { sampleBusinessBackup } from './fixtures/sampleBusiness';
import type { BackupFile } from '../src/data/backup';
import type { UserMode } from '../src/domain/types';
import { onboard, type Mode } from './helpers';
import { startLesson } from './tourHelpers';

interface Screen {
  name: string;
  path: string;
  /** The h1 the screen should show (a regular expression), when it's fixed. */
  heading?: RegExp;
  /** Needs sales tracking (Collector mode has it off unless turned on). */
  sales?: boolean;
  /** A record that doesn't exist: the screen should say so, under a heading, with a way back. */
  missing?: boolean;
}

function screensFor(b: BackupFile): Screen[] {
  const d = b.data;
  const item = d.items.find((i) => i.quantity > 0)!;
  const lot = d.lots.find((l) => d.bidPlans.some((p) => p.purchase?.lotId === l.id)) ?? d.lots[0];
  const draft = d.bidPlans.find((p) => p.status === 'draft')!;
  const source = d.sourcing.sources[0];
  const trip = d.sourcing.sessions[0];
  const payout = d.marketplace.transactions.find((t) => t.payoutId)?.payoutId;
  const close = d.monthlyClose.closes[0];
  const year = new Date().getFullYear();
  return [
    { name: 'overview', path: '/' },
    { name: 'inventory', path: '/inventory' },
    { name: 'item', path: `/inventory/${item.id}` },
    { name: 'lots', path: '/inventory/lots' },
    { name: 'lot', path: `/inventory/lots/${lot.id}` },
    { name: 'lot-performance', path: `/inventory/lots/${lot.id}/performance` },
    { name: 'lots-history', path: '/inventory/lots/performance' },
    { name: 'bids', path: '/inventory/bids' },
    { name: 'bid-plan', path: `/inventory/bids/${draft.id}` },
    { name: 'bid-new', path: '/inventory/bids/new' },
    { name: 'sales', path: '/sales', sales: true },
    { name: 'close', path: '/sales/close', sales: true },
    { name: 'close-history', path: '/sales/close/history', sales: true },
    ...(close ? [{ name: 'close-report', path: `/sales/close/${close.month}/report`, sales: true }] : []),
    { name: 'year-end', path: '/sales/year-end', sales: true },
    { name: 'year-report', path: `/sales/year-end/${year}/report`, sales: true },
    { name: 'planning', path: '/sales/planning', sales: true },
    { name: 'payouts', path: '/sales/payouts', sales: true },
    ...(payout ? [{ name: 'payout', path: `/sales/payouts/${payout}`, sales: true }] : []),
    { name: 'insights', path: '/insights' },
    { name: 'sourcing', path: '/insights/sourcing' },
    { name: 'source', path: `/insights/sourcing/source/${encodeURIComponent(source.id)}` },
    { name: 'trip', path: `/insights/sourcing/trips/${trip.id}` },
    { name: 'count', path: '/count' },
    { name: 'settings', path: '/settings' },
    { name: 'learn', path: '/learn' },
  ];
}

const EMPTY_SCREENS: Screen[] = [
  '/', '/inventory', '/inventory/lots', '/inventory/lots/performance', '/inventory/bids', '/sales', '/sales/close', '/sales/close/history',
  '/sales/year-end', '/sales/planning', '/sales/payouts', '/insights', '/insights/sourcing', '/count', '/settings', '/learn',
].map((path) => ({ name: `empty${path.replace(/\//g, '-') || '-overview'}`, path, sales: path.startsWith('/sales') }));

/** Links to records that don't exist (deleted, merged, or a bad bookmark). */
const MISSING_SCREENS: Screen[] = [
  { name: 'missing-item', path: '/inventory/no-such-item' },
  { name: 'missing-lot', path: '/inventory/lots/no-such-lot' },
  { name: 'missing-lot-performance', path: '/inventory/lots/no-such-lot/performance' },
  { name: 'missing-bid', path: '/inventory/bids/no-such-plan' },
  { name: 'missing-close-report', path: '/sales/close/2099-13/report', sales: true },
  { name: 'missing-year-report', path: '/sales/year-end/1899/report', sales: true },
  { name: 'missing-payout', path: '/sales/payouts/no-such-payout', sales: true },
  { name: 'missing-source', path: '/insights/sourcing/source/no-such-source' },
  { name: 'missing-trip', path: '/insights/sourcing/trips/no-such-trip' },
  { name: 'missing-route', path: '/no-such-page' },
].map((x) => ({ ...x, missing: true }));

interface Problem {
  screen: string;
  kind: string;
  detail: string;
}

async function restore(page: Page, backup: BackupFile) {
  await page.goto('./');
  await page.getByTestId('onboarding-restore').getByRole('button', { name: 'Restore a backup' }).click();
  const dialog = page.getByTestId('restore-dialog');
  await dialog.getByTestId('restore-file').setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await dialog.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function sweep(page: Page, info: TestInfo, label: string, screens: Screen[], opts: { salesOn: boolean }): Promise<Problem[]> {
  const problems: Problem[] = [];
  let current = 'start';
  page.on('pageerror', (e) => problems.push({ screen: current, kind: 'exception', detail: e.message }));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push({ screen: current, kind: 'console', detail: m.text().slice(0, 300) });
  });
  for (const s of screens) {
    if (s.sales && !opts.salesOn) continue;
    current = s.name;
    await page.goto(`./#${s.path}`);
    // Let the screen render and settle (no fixed sleeps: wait for its heading, then for idle).
    const h1 = page.getByRole('heading', { level: 1 }).first();
    try {
      await expect(h1).toBeVisible({ timeout: 8000 });
    } catch {
      problems.push({ screen: s.name, kind: 'render', detail: 'no level-1 heading' });
      continue;
    }
    const heading = (await h1.innerText()).trim();
    if (!s.missing && /not found|doesn’t exist|couldn’t find/i.test(heading)) problems.push({ screen: s.name, kind: 'not-found', detail: heading });
    if (s.missing && !(await page.locator('main a[href^="#/"], main button').count())) problems.push({ screen: s.name, kind: 'dead-end', detail: 'no link or button to go on' });
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    // Let colour fades finish (e.g. buttons with transition-colors after a theme change): checked
    // mid-fade, text can briefly fail contrast although both end colours pass (SP-017).
    await page.evaluate(() =>
      Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => undefined))),
    );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) problems.push({ screen: s.name, kind: 'overflow', detail: `${overflow}px sideways scroll` });
    // WCAG 2.2 AA (adds e.g. 24 px minimum tap targets) on top of 2.1 AA.
    const { violations } = await new AxeBuilder({ page }).exclude('.animate-toast-in').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    for (const v of violations)
      problems.push({ screen: s.name, kind: `axe:${v.id}`, detail: `${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}` });
    await page.screenshot({ path: `${info.project.outputDir}/sweep/${info.project.name}/${label}/${s.name}.png`, fullPage: true });
  }
  return problems;
}

function report(info: TestInfo, label: string, problems: Problem[]) {
  void info.attach(`${label}-problems.json`, { body: JSON.stringify(problems, null, 2), contentType: 'application/json' });
  expect(problems.map((p) => `[${label}] ${p.screen} ${p.kind}: ${p.detail}`)).toEqual([]);
}

const MODES: [Mode, UserMode][] = [
  ['Reseller', 'reseller'],
  ['Collector', 'collector'],
  ['Small business', 'business'],
];

for (const [label, mode] of MODES) {
  test(`${label}: every screen with a full sample business has no errors, accessibility violations or sideways scrolling`, async ({ page }, info) => {
    test.setTimeout(240_000);
    const backup = sampleBusinessBackup(undefined, mode);
    await restore(page, backup);
    report(info, mode, await sweep(page, info, mode, screensFor(backup), { salesOn: true }));
  });

  test(`${label}: every screen of a new, empty account has no errors, accessibility violations or sideways scrolling`, async ({ page }, info) => {
    test.setTimeout(180_000);
    await onboard(page, label);
    report(info, `${mode}-empty`, await sweep(page, info, `${mode}-empty`, [...EMPTY_SCREENS, ...MISSING_SCREENS], { salesOn: mode !== 'collector' }));
  });
}

test.describe('small phone (320 px wide)', () => {
  // The narrowest screen we support (e.g. iPhone SE 1st gen, small Androids): no sideways scroll.
  test.use({ viewport: { width: 320, height: 568 } });
  test('every screen with a full sample business passes the same checks', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'one phone-sized run is enough');
    test.setTimeout(240_000);
    const backup = sampleBusinessBackup(undefined, 'business');
    await restore(page, backup);
    report(info, 'phone-320', await sweep(page, info, 'phone-320', screensFor(backup), { salesOn: true }));
  });
});

test('dark mode: every screen with a full sample business passes the same checks', async ({ page }, info) => {
  test.setTimeout(240_000);
  const backup = sampleBusinessBackup(undefined, 'reseller');
  backup.settings.theme = 'dark';
  await restore(page, backup);
  await expect(page.locator('html')).toHaveClass(/dark/);
  report(info, 'dark', await sweep(page, info, 'dark', screensFor(backup), { salesOn: true }));
});

test('demo mode: every screen with the demo data passes the same checks, in both themes', async ({ page }, info) => {
  // The demo shows lots, Max Bid plans, sources and planning (SP-009): sweep it like real data.
  test.setTimeout(300_000);
  await onboard(page, 'Reseller', true);
  const data = await page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('stockpilot');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get('data:demo');
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        };
      }),
  );
  const screens = screensFor({ data } as BackupFile);
  report(info, 'demo', await sweep(page, info, 'demo', screens, { salesOn: true }));
  await page.emulateMedia({ colorScheme: 'dark' });
  // Wait for the app to switch before the first screen (SP-017): otherwise the Overview can draw in
  // light colours and fade to dark while it's being checked.
  await expect(page.locator('html')).toHaveClass(/dark/);
  report(info, 'demo-dark', await sweep(page, info, 'demo-dark', screens, { salesOn: true }));
});

// The Demo and Practice banners sit on every screen while they're on, in white text on the demo
// colour: check them in both themes (the sweeps above use your own records, so they never show).
for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme} theme: the Demo and Practice banners meet WCAG AA contrast`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await onboard(page, 'Reseller', true);
    await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^(?!.*dark)/);
    const banner = async (testId: string) => {
      await expect(page.getByTestId(testId)).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).include(`[data-testid="${testId}"]`).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(violations.map((v) => `${testId}: ${v.id} ${v.nodes.map((n) => n.failureSummary).join(' | ')}`)).toEqual([]);
    };
    await banner('demo-banner');
    await page.getByTestId('demo-banner').getByRole('button', { name: 'Exit demo' }).click();
    await expect(page.getByTestId('demo-banner')).toBeHidden();
    await startLesson(page, 'practice-add-item');
    await banner('practice-banner');
  });
}
