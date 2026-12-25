// Independent verification of the Learning Center (QA, December 2026).
//
// Walks every one of the 17 lessons to the end in each mode, on desktop and on a phone, like a
// person would: typing real answers into field steps, tapping the highlighted control on action
// steps and pressing Next on look steps. On every step it checks that the control the lesson points
// at exists, is on screen and uncovered, that the lesson box and its buttons fit the screen, that
// the page doesn't scroll sideways and that the text has no template mistakes.
//
// Financial figures quoted by the lessons are checked against values worked out here from first
// principles (not from the app's own engine), and against the figures on the page.
//
// Practice isolation is checked on the raw stored records: the real (or demo) dataset in IndexedDB
// must be identical before and after every lesson, and a backup taken afterwards must contain no
// practice records.

import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { SCAN_PORT } from '../playwright.config';
import { addItem, nav, onboard, recordSale, saved, type Mode } from './helpers';
import { buttonsInside, expectReachable, fieldOf, lessonRow, openLearn, pop, step, tap } from './tourHelpers';

const ALL_LESSONS = [
  'tour-dashboard',
  'practice-add-item',
  'practice-record-sale',
  'inventory-levels',
  'profit-by-source',
  'monthly-close',
  'financial-planning',
  'backup',
  'ai-scanner',
  'max-bid',
  'bulk-lots',
  'payouts',
  'predicted-actual',
  'collector-add',
  'collector-organize',
  'collector-valuation',
  'collector-sales',
] as const;
type LessonId = (typeof ALL_LESSONS)[number];

/** Lessons that need sales tracking (off by default in Collector mode). */
const NEEDS_SALES: LessonId[] = ['practice-record-sale', 'monthly-close', 'financial-planning', 'payouts'];

/** What a person types at each field step (lesson/step). Anything else: Next, or a tap on the control. */
const ANSWERS: Record<string, string> = {
  'practice-add-item/name': 'Verify mug',
  'practice-add-item/quantity': '4',
  'practice-add-item/cost': '7.25',
  'practice-add-item/price': '19.99',
  'practice-record-sale/item': '<first>',
  'practice-record-sale/price': '23.45',
  'practice-record-sale/fees': '3.17',
  'max-bid/resale': '1000',
  'max-bid/roi': '50',
  'collector-add/name': 'Verify 1986 card',
  'collector-add/cost': '15.50',
  'collector-add/value': '42',
  'collector-add/value-details': '42',
  'collector-add/condition': 'Near mint',
  'collector-add/date': '<today>',
  'collector-add/where': 'Verify card show',
};
/** Optional actions worth doing for real (they change nothing): tap rather than Next. */
const TAP_OPTIONAL = new Set(['profit-by-source/time-tab']);

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cents = (n: number) => Math.round(n * 100);
const pct1 = (num: number, den: number) => `${(Math.round((num / den) * 1000) / 10).toFixed(1)}%`;

// --- Expected figures, worked out independently ---------------------------------------------------

// practice-add-item: 4 × $7.25.
const ADD_INVENTORY_COST = money(4 * 7.25); // $29.00
// practice-record-sale started from the Learning Center sells the lesson's own practice mug (3 × $8,
// asking $20): one unit at $23.45 with $3.17 fees.
const SALE = { revenue: 23.45, cogs: 8, expenses: 3.17 };
const SALE_PROFIT = (cents(SALE.revenue) - cents(SALE.cogs) - cents(SALE.expenses)) / 100; // 12.28
// max-bid: $1,000 resale, Expected scenario defaults (100% of estimate, 20% unsold, 15% fees, no
// shipping or buying costs), 50% target return.
const BID_NET = 1000 * (1 - 0.2) * (1 - 0.15); // 680
const BID_MAX = Math.floor((BID_NET / 1.5) * 100) / 100; // 453.33
// bulk-lots: $100 split by estimated value $150 : $50.
const LOT_SHARES = [100 * (150 / 200), 100 * (50 / 200)]; // 75, 25
// predicted-actual: a plan for 2 radios at $60 and 2 speakers at $40, Expected scenario, 50% target
// return; bought for $80; sold 2 radios at $45 (fees $9) and 1 speaker at $40 (fees $4).
const PLAN_NET = 200 * 0.8 * 0.85; // 136
const PLAN_ALLIN = Math.floor((PLAN_NET / 1.5) * 100) / 100; // 90.66
const PLAN_PROFIT = (cents(PLAN_NET) - cents(PLAN_ALLIN)) / 100; // 45.34
const PAID = 80;
const RADIO_UNIT_COST = (PAID * (120 / 200)) / 2; // 24
const SPEAKER_UNIT_COST = (PAID * (80 / 200)) / 2; // 16
const SOLD = { revenue: 2 * 45 + 40, cogs: 2 * RADIO_UNIT_COST + SPEAKER_UNIT_COST, expenses: 9 + 4 }; // 130, 64, 13
const REALIZED = SOLD.revenue - SOLD.cogs - SOLD.expenses; // 53
// The unsold speaker is projected at the plan's own net proceeds for its share of the estimate (the
// plan's unsold allowance and fee both apply): $136 × ($40 / $200) = $27.20. Projected net = $117 + $27.20.
const PROJECTED_NET_PAGE = SOLD.revenue - SOLD.expenses + PLAN_NET * (40 / 200); // 144.20
const PROJECTED_PROFIT = (cents(PROJECTED_NET_PAGE) - cents(PAID)) / 100; // 64.20
const PROFIT_DIFF = (cents(PROJECTED_PROFIT) - cents(PLAN_PROFIT)) / 100; // 18.86

// --- Raw stored records ------------------------------------------------------------------------------

/** The stored records and photos of one dataset, straight from IndexedDB. */
async function rawDataset(page: Page, dataset: 'real' | 'demo' | 'practice'): Promise<string> {
  await saved(page);
  return page.evaluate(async (ds) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('stockpilot');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const req = <T,>(r: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    const data = await req(db.transaction('kv').objectStore('kv').get(`data:${ds}`));
    const photos = await req(db.transaction('photos').objectStore('photos').index('by_dataset').getAll(ds));
    db.close();
    return JSON.stringify({ data: data ?? null, photos: photos.map((p: { id: string; full: string }) => [p.id, p.full.length]) });
  }, dataset);
}

/** Settings that aren't Learning Center progress (mode, currency, demo…) must survive every lesson. */
async function coreSettings(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('stockpilot');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const s = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const r = db.transaction('kv').objectStore('kv').get('settings');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    db.close();
    const { tutorial: _t, practiceActive: _p, ...rest } = s;
    return JSON.stringify(rest);
  });
}

// --- The walker --------------------------------------------------------------------------------------

interface Visit {
  lesson: string;
  step: string;
  title: string;
  body: string;
  highlighted: number;
}

const TEMPLATE_MISTAKES = /undefined|NaN|\bnull\b|\[object|\$-|−\$-|Infinity/;

/** Per-step checks that need the page as it is on that step (lesson/step → check). */
type StepCheck = (page: Page) => Promise<void>;

async function checkStep(page: Page, lesson: string): Promise<Visit> {
  const p = pop(page);
  await expect(p).toBeVisible();
  await expect(p, `${lesson}: the step's control should be found`).not.toHaveAttribute('data-target-found', 'false', { timeout: 4000 });
  const id = (await p.getAttribute('data-step'))!;
  const title = (await page.locator(`#${await p.getAttribute('aria-labelledby')}`).innerText()).trim();
  const body = (await page.getByTestId('tour-body').innerText()).trim();
  expect(body, `${lesson}/${id}: no dead end`).not.toContain('can’t find');
  expect(`${title} ${body}`, `${lesson}/${id}: text has no template mistakes`).not.toMatch(TEMPLATE_MISTAKES);
  const highlighted = await page.locator(`[data-tour-active="${id}"]`).count();
  if ((await p.getAttribute('data-target-found')) === 'true') await expectReachable(page);
  await buttonsInside(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${lesson}/${id}: no sideways scrolling`).toBeLessThanOrEqual(1);
  return { lesson, step: id, title, body, highlighted };
}

async function today(page: Page) {
  return page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

/** Starts a lesson from the Learning Center and completes it, checking every step. */
async function complete(page: Page, lesson: LessonId, checks: Record<string, StepCheck> = {}, opts: { resume?: boolean } = {}): Promise<Visit[]> {
  await openLearn(page);
  const row = lessonRow(page, lesson);
  await expect(row, `${lesson} is listed`).toBeVisible();
  await expect(row, `${lesson} can run`).toHaveAttribute('data-available', 'true');
  await row.getByTestId(opts.resume ? 'learn-resume' : 'learn-start').click();
  await expect(pop(page)).toBeVisible();
  const visits: Visit[] = [];
  for (let i = 0; i < 40; i++) {
    const v = await checkStep(page, lesson);
    visits.push(v);
    const key = `${lesson}/${v.step}`;
    if (checks[key]) await checks[key](page);
    if (await page.getByTestId('tour-finish').isVisible()) {
      await page.getByTestId('tour-finish').click();
      await expect(pop(page)).toBeHidden();
      await expect(page.getByTestId('practice-banner')).toBeHidden();
      return visits;
    }
    if (key in ANSWERS) {
      const input = await fieldOf(page, v.step);
      const tag = await input.evaluate((n) => `${n.tagName}:${(n as HTMLInputElement).type ?? ''}`);
      if (tag.startsWith('SELECT')) {
        await input.selectOption({ index: 1 });
      } else {
        const value = ANSWERS[key] === '<today>' ? await today(page) : ANSWERS[key];
        await input.fill(value);
        await page.keyboard.press(tag === 'INPUT:date' ? 'Enter' : 'Tab');
      }
    } else if (TAP_OPTIONAL.has(key) || !(await page.getByTestId('tour-next').isVisible())) {
      await tap(page, v.step);
    } else {
      await page.getByTestId('tour-next').click();
    }
    await expect(pop(page), `${key} should move on`).not.toHaveAttribute('data-step', v.step);
  }
  throw new Error(`${lesson} didn't finish within 40 steps`);
}

function bodyOf(visits: Visit[], lesson: string, stepId: string): string {
  const v = visits.find((x) => x.lesson === lesson && x.step === stepId);
  expect(v, `${lesson}/${stepId} was shown`).toBeTruthy();
  return v!.body;
}

// --- Checks of figures on the page, made while the step is showing -----------------------------------

const PAGE_CHECKS: Record<string, StepCheck> = {
  'tour-dashboard/headline': async (page) => {
    // Both cards the text describes are highlighted.
    await expect(page.locator('[data-tour-active="headline"]')).toHaveCount(2);
  },
  'practice-record-sale/revenue': async (page) => {
    await expect(page.getByTestId('sales-revenue')).toContainText(money(SALE.revenue));
  },
  'practice-record-sale/cogs': async (page) => {
    await expect(page.getByTestId('sales-cogs')).toContainText(money(SALE.cogs));
  },
  'practice-record-sale/profit': async (page) => {
    await expect(page.getByTestId('sales-net')).toContainText(money(SALE_PROFIT));
  },
  'practice-record-sale/margin': async (page) => {
    await expect(page.getByTestId('sales-margin')).toContainText(pct1(SALE_PROFIT, SALE.revenue));
  },
  'practice-record-sale/roi': async (page) => {
    await expect(page.getByTestId('sales-roi')).toContainText(pct1(SALE_PROFIT, SALE.cogs));
  },
  'max-bid/result': async (page) => {
    await expect(page.getByTestId('bid-max')).toHaveText(money(BID_MAX));
  },
  'max-bid/breakdown': async (page) => {
    await expect(page.getByTestId('bid-net')).toContainText(money(BID_NET));
  },
  'bulk-lots/split': async (page) => {
    const items = page.getByTestId('lot-items');
    await expect(items).toContainText(money(LOT_SHARES[0]));
    await expect(items).toContainText(money(LOT_SHARES[1]));
  },
  'monthly-close/rollforward': async (page) => {
    const rf = page.getByTestId('rollforward');
    await expect(rf).toContainText('$16.00');
    await expect(rf).toContainText('$24.00');
    await expect(rf).toContainText('$8.00');
  },
  'predicted-actual/earned': async (page) => {
    await expect(page.getByTestId('perf-realized')).toContainText(money(REALIZED));
  },
  'predicted-actual/prediction': async (page) => {
    const row = page.getByTestId('perf-row-profit');
    await expect(row).toContainText(money(PLAN_PROFIT));
    await expect(row).toContainText(money(PROJECTED_PROFIT));
    await expect(row).toContainText(`+${money(PROFIT_DIFF)}`);
  },
};

/** The lesson text quotes the same figures, worked through correctly. */
function checkLessonFigures(visits: Visit[], mode: Mode) {
  const has = (lesson: string) => visits.some((v) => v.lesson === lesson);
  if (has('practice-add-item')) {
    expect(bodyOf(visits, 'practice-add-item', 'result')).toContain(`4 × $7.25 = ${ADD_INVENTORY_COST}`);
  }
  if (has('practice-record-sale')) {
    expect(bodyOf(visits, 'practice-record-sale', 'revenue')).toContain(money(SALE.revenue));
    expect(bodyOf(visits, 'practice-record-sale', 'cogs')).toContain(`= ${money(SALE.cogs)}`);
    expect(bodyOf(visits, 'practice-record-sale', 'profit')).toContain(
      `${money(SALE.revenue)} − ${money(SALE.cogs)} − ${money(SALE.expenses)} = ${money(SALE_PROFIT)}`,
    );
    expect(bodyOf(visits, 'practice-record-sale', 'margin')).toContain(`${money(SALE_PROFIT)} ÷ ${money(SALE.revenue)} = ${pct1(SALE_PROFIT, SALE.revenue)}`);
    expect(bodyOf(visits, 'practice-record-sale', 'roi')).toContain(`${money(SALE_PROFIT)} ÷ ${money(SALE.cogs)} = ${pct1(SALE_PROFIT, SALE.cogs)}`);
  }
  if (has('max-bid')) {
    expect(bodyOf(visits, 'max-bid', 'result')).toContain(`the most to bid is ${money(BID_MAX)}`);
    const b = bodyOf(visits, 'max-bid', 'breakdown');
    expect(b).toContain(money(BID_NET));
    expect(b).toContain(money(BID_MAX));
  }
  if (has('bulk-lots')) {
    const b = bodyOf(visits, 'bulk-lots', 'split');
    expect(b).toContain(`$${LOT_SHARES[0]}`);
    expect(b).toContain(`$${LOT_SHARES[1]}`);
    expect(b).toContain('(75%)');
  }
  if (has('payouts')) {
    // The illustrative example's own arithmetic: sales − fees = expected; expected − paid = gap.
    const b = bodyOf(visits, 'payouts', 'difference');
    const [sales, fees, expected, paid, gap] = [...b.matchAll(/\$(\d+\.\d{2})/g)].map((m) => cents(Number(m[1])));
    expect(sales - fees).toBe(expected);
    expect(expected - paid).toBe(gap);
  }
  if (has('monthly-close')) {
    const b = bodyOf(visits, 'monthly-close', 'rollforward');
    expect(b).toMatch(/\$0\.00 at the start, items bought \+\$24\.00, cost of goods sold −\$8\.00 = \$16\.00 expected, and your item records show \$16\.00\. They match, so it’s verified\./);
  }
  if (has('predicted-actual')) {
    expect(bodyOf(visits, 'predicted-actual', 'stage')).toContain('3 of 4 units have sold');
    expect(bodyOf(visits, 'predicted-actual', 'earned')).toContain(
      `revenue ${money(SOLD.revenue)} − their share of the lot’s cost ${money(SOLD.cogs)} − selling expenses ${money(SOLD.expenses)} = ${money(REALIZED)} realized profit`,
    );
    const pred = bodyOf(visits, 'predicted-actual', 'prediction');
    expect(pred).toContain(`predicted ${money(PLAN_PROFIT)} profit`);
    expect(pred).toContain(`up to ${money(PLAN_ALLIN)}`);
    expect(pred).toContain(`projected final profit is ${money(PROJECTED_PROFIT)}: ahead of the prediction by +${money(PROFIT_DIFF)} (+${(Math.round((PROFIT_DIFF / PLAN_PROFIT) * 1000) / 10).toFixed(1)}%)`);
    const why = bodyOf(visits, 'predicted-actual', 'why');
    const paidLess = (cents(PLAN_ALLIN) - cents(PAID)) / 100;
    const netDiff = (cents(PROJECTED_NET_PAGE) - cents(PLAN_NET)) / 100;
    expect(cents(paidLess) + cents(netDiff)).toBe(cents(PROFIT_DIFF)); // the reasons add up
    expect(why).toContain(`(+${money(paidLess)})`);
    expect(why).toContain(`(+${money(netDiff)})`);
    expect(why).toContain(`+${money(PROFIT_DIFF)} difference in profit`);
    expect(why).toContain(`brought ${money(SOLD.revenue)}; at the plan’s prices it would have brought ${money(160)} (−18.75%)`);
  }
  if (has('collector-add')) {
    expect(bodyOf(visits, 'collector-add', 'result')).toContain('you paid $15.50, and you estimate it’s worth $42.00');
  }
  // Collector wording: no "inventory" in collector-only lessons' practice intro.
  if (mode === 'Collector' && has('collector-add')) {
    expect(bodyOf(visits, 'collector-add', 'intro')).toContain('your own collection');
  }
}

// --- Tests -------------------------------------------------------------------------------------------

/** Real records to protect: an item that sold once, another in stock (and in collector mode, an item). */
async function seedRealRecords(page: Page, mode: Mode) {
  await nav(page, mode === 'Collector' ? 'Collection' : 'Inventory');
  // Collectors have no asking price on the main form (it's under More details).
  const asking = (v: string) => (mode === 'Collector' ? undefined : v);
  await addItem(page, { name: 'Real brass compass', quantity: 2, cost: '30', asking: asking('75') });
  await addItem(page, { name: 'Real wool blanket', quantity: 1, cost: '12.50', asking: asking('40') });
  if (mode !== 'Collector') {
    await nav(page, 'Sales & Profit');
    await page.getByRole('button', { name: /^Record (your first )?sale$/ }).first().click();
    await recordSale(page, { item: 'Real brass compass', price: '70', fees: '9.10' });
    await expect(page.getByTestId('sale-form')).toBeHidden();
  }
}

function lessonsFor(mode: Mode): LessonId[] {
  return ALL_LESSONS.filter((l) => l !== 'ai-scanner' && (mode !== 'Collector' || !NEEDS_SALES.includes(l)));
}

for (const mode of ['Small business', 'Reseller', 'Collector'] as Mode[]) {
  test(`${mode}: every lesson runs to the end, quotes correct figures, and never changes real records`, async ({ page }, info) => {
    test.setTimeout(360_000);
    await onboard(page, mode);
    await seedRealRecords(page, mode);
    const realBefore = await rawDataset(page, 'real');
    const settingsBefore = await coreSettings(page);
    expect(JSON.parse(realBefore).data.items).toHaveLength(2);

    const visits: Visit[] = [];
    for (const lesson of lessonsFor(mode)) {
      visits.push(...(await complete(page, lesson, PAGE_CHECKS)));
      // After each lesson: the real records are exactly as they were, and no demo records appeared.
      expect(await rawDataset(page, 'real'), `${lesson} must not change real records`).toBe(realBefore);
      expect(JSON.parse(await rawDataset(page, 'demo')).data, `${lesson} must not create demo records`).toBeNull();
    }
    expect(await coreSettings(page)).toBe(settingsBefore);
    checkLessonFigures(visits, mode);

    // Every lesson that ran is marked completed in the Learning Center.
    await openLearn(page);
    for (const lesson of lessonsFor(mode)) await expect(lessonRow(page, lesson)).toHaveAttribute('data-status', 'completed');
    // Lessons that can't run here say why instead of offering a start button that fails.
    for (const lesson of ALL_LESSONS.filter((l) => !lessonsFor(mode).includes(l))) {
      await expect(lessonRow(page, lesson)).toHaveAttribute('data-available', 'false');
      await expect(lessonRow(page, lesson).getByTestId('learn-unavailable')).toBeVisible();
    }

    // The real lists show only real records.
    await nav(page, mode === 'Collector' ? 'Collection' : 'Inventory');
    await expect(page.getByTestId('inventory-item')).toHaveCount(2);
    await expect(page.getByTestId('inventory-item').filter({ hasText: /Practice|Verify/ })).toHaveCount(0);

    // A backup made afterwards holds the real records and nothing from practice.
    await nav(page, 'Settings');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const file = await readFile((await (await download).path())!, 'utf8');
    expect(file).toContain('Real brass compass');
    expect(file).not.toMatch(/Practice coffee mug|Verify mug|Practice pallet|Practice box lot|Verify 1986 card|Practice thrift store|Practice table lamp/);

    await info.attach('lesson-steps.json', { body: JSON.stringify(visits, null, 2), contentType: 'application/json' });
  });
}

test('demo data: practice lessons never change the demo records', async ({ page }) => {
  test.setTimeout(240_000);
  await onboard(page, 'Reseller', true);
  const demoBefore = await rawDataset(page, 'demo');
  expect(JSON.parse(demoBefore).data.items.length).toBeGreaterThan(5);
  const visits: Visit[] = [];
  for (const lesson of ['practice-add-item', 'practice-record-sale', 'monthly-close', 'max-bid', 'bulk-lots', 'predicted-actual', 'profit-by-source', 'collector-add'] as LessonId[]) {
    visits.push(...(await complete(page, lesson, PAGE_CHECKS)));
    expect(await rawDataset(page, 'demo'), `${lesson} must not change demo records`).toBe(demoBefore);
    expect(JSON.parse(await rawDataset(page, 'real')).data?.items ?? [], `${lesson} must not create real records`).toHaveLength(0);
  }
  checkLessonFigures(visits, 'Reseller');
  await expect(page.getByTestId('demo-banner')).toBeVisible();
});

test('a page reload in the middle of a practice form resumes the lesson in practice, and completes', async ({ page }) => {
  await onboard(page, 'Small business');
  await seedRealRecords(page, 'Small business');
  const realBefore = await rawDataset(page, 'real');
  await openLearn(page);
  await lessonRow(page, 'practice-add-item').getByTestId('learn-start').click();
  await page.getByTestId('tour-next').click();
  await tap(page, 'go-inventory');
  await step(page, 'open-form');
  await tap(page, 'open-form');
  await step(page, 'name');
  await (await fieldOf(page, 'name')).fill('Reloaded mug');
  await page.keyboard.press('Tab');
  await step(page, 'quantity');
  await saved(page);
  await page.reload();
  await expect(pop(page)).toBeVisible();
  await expect(page.getByTestId('practice-banner')).toBeVisible();
  await step(page, 'open-form');
  expect(await rawDataset(page, 'real')).toBe(realBefore);
  await page.getByTestId('tour-exit').click();
  await expect(pop(page)).toBeHidden();
  await expect(page.getByTestId('practice-banner')).toBeHidden();
  // Resume from the Learning Center (it picks up at the step that opens the form) and finish it.
  const visits = await complete(page, 'practice-add-item', PAGE_CHECKS, { resume: true });
  expect(visits[0].step).toBe('open-form');
  checkLessonFigures(visits, 'Small business');
  expect(await rawDataset(page, 'real')).toBe(realBefore);
});

test.describe('small phone (320 px wide)', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });
  test('a lesson’s last step fits the screen, including a long “Next: …” lesson button', async ({ page }) => {
    await onboard(page, 'Small business');
    // "Checking inventory levels" is followed by "Sourcing Performance and profit per hour" on this path.
    const visits = await complete(page, 'inventory-levels');
    expect(visits.at(-1)!.step).toBe('done');
    await openLearn(page);
    await lessonRow(page, 'inventory-levels').getByTestId('learn-start').click();
    for (let i = 0; i < 4; i++) await page.getByTestId('tour-next').click();
    await expect(page.getByTestId('tour-next-lesson')).toContainText('Sourcing Performance and profit per hour');
    await buttonsInside(page);
  });
});

test.describe('AI build (mocked backend)', () => {
  test.use({ baseURL: `http://localhost:${SCAN_PORT}/` });
  for (const mode of ['Reseller', 'Collector', 'Small business'] as Mode[]) {
    test(`${mode}: the AI scanner lesson runs to the end and sends nothing`, async ({ page }) => {
      const calls: string[] = [];
      await page.route('http://scan.test/**', (r) => {
        calls.push(r.request().url());
        return r.abort();
      });
      await onboard(page, mode);
      const realBefore = await rawDataset(page, 'real');
      await complete(page, 'ai-scanner', PAGE_CHECKS);
      expect(await rawDataset(page, 'real')).toBe(realBefore);
      expect(calls).toEqual([]);
    });
  }
});
