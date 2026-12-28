// Price-paid guard check (run by run.sh). One origin serves an older beta build at /old/ and this
// build at /new/, so both share one IndexedDB, as tabs do during a real update. Everything happens in
// throwaway browser profiles with made-up records. Tests 8 to 11 of docs/PRICE_PAID_GUARD.md.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const S = process.env.WORK;
const PORT = 4183;
const ORIGIN = `http://localhost:${PORT}`;
const ROOTS = { old: `${S}/old/dist`, new: `${S}/new-dist` };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const problems = [];
const log = (...a) => console.log(...a);
const check = (ok, what) => {
  log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const server = createServer((req, res) => {
  const [, which, ...rest] = decodeURIComponent(new URL(req.url, ORIGIN).pathname).split('/');
  const root = ROOTS[which];
  let file = root && normalize(join(root, rest.join('/') || 'index.html'));
  if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!root || !file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));

/** Reads one key from whatever database version is there. Only call when no upgrade is waiting. */
const readKv = (page, key) =>
  page.evaluate((key) => new Promise((resolve, reject) => {
    const open = indexedDB.open('stockpilot');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const get = open.result.transaction('kv').objectStore('kv').get(key);
      get.onsuccess = () => { const v = get.result; const version = open.result.version; open.result.close(); resolve({ value: v, version }); };
      get.onerror = () => reject(get.error);
    };
  }), key);

/** Settings that skip first-run onboarding, written before either build loads (both read them). */
const seed = (page) =>
  page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('stockpilot');
    open.onupgradeneeded = () => {
      open.result.createObjectStore('kv');
      open.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ onboarded: true, mode: 'reseller' }, 'settings');
      tx.oncomplete = () => { open.result.close(); resolve(true); };
    };
  }));

const saved = (page) => page.waitForFunction(() => !document.documentElement.hasAttribute('data-saving'));

async function open(page, url) {
  await page.goto(url);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  const skip = page.getByTestId('tour-welcome-skip');
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function addItemIn(page, name) {
  await page.getByRole('button', { name: /^Add (your first )?item$/ }).first().click();
  const form = page.getByTestId('item-form');
  await form.getByLabel('Item name').fill(name);
  await form.getByRole('textbox', { name: 'Quantity', exact: true }).fill('1');
  await form.getByLabel('Cost per item').fill('5');
  await form.getByRole('button', { name: 'Add item' }).click();
  await form.waitFor({ state: 'hidden' });
  await saved(page);
}

const errors = [];
const contexts = [];
const newContext = async () => {
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sp-pricepaid-')));
  contexts.push(ctx);
  return ctx;
};
const newPage = async (ctx, label) => {
  const page = ctx.pages().find((p) => p.url() === 'about:blank') ?? (await ctx.newPage());
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  return page;
};
process.on('uncaughtException', async (e) => {
  console.error(e);
  if (process.env.DEBUG_DIR) {
    for (const [c, ctx] of contexts.entries()) for (const [i, p] of ctx.pages().entries()) await p.screenshot({ path: `${process.env.DEBUG_DIR}/ctx${c}-tab${i}.png` }).catch(() => {});
  }
  process.exit(1);
});

// ---------------------------------------------------------------------------------------------------
log('A. one profile: the older build, then this build saves a receipt split by price paid');
const a = await newContext();
const oldTab = await newPage(a, 'old tab');
await oldTab.goto(`${ORIGIN}/old/version.json`);
await seed(oldTab);
await open(oldTab, `${ORIGIN}/old/#/inventory`);
await addItemIn(oldTab, 'Saved by the older build');
const start = await readKv(oldTab, 'data:real');
check(start.version === 2 && start.value.items.length === 1, `the older build saved its record at database version 2 (is ${start.version})`);

const newTab = await newPage(a, 'new tab');
await open(newTab, `${ORIGIN}/new/#/inventory`);
await newTab.getByText('Saved by the older build').first().waitFor({ timeout: 10000 });
check(!(await newTab.getByTestId('waiting-for-old-tab').count()), 'this build opens beside the older build without waiting (both at version 2)');
const secondTab = await newPage(a, 'second new tab');
await open(secondTab, `${ORIGIN}/new/#/inventory`);
await secondTab.getByText('Saved by the older build').first().waitFor({ timeout: 10000 });
check((await readKv(newTab, 'data:real')).version === 2, 'opening this build alone leaves the database at version 2');

// 8. The first price-paid save (a restore: no form makes such a lot yet).
log('8. this build saves a lot split by price paid while the older build is open');
await newTab.goto(`${ORIGIN}/new/#/settings`);
await newTab.getByRole('button', { name: 'Restore from backup' }).click();
const dialog = newTab.getByTestId('restore-dialog');
await dialog.getByTestId('restore-file').setInputFiles(`${S}/receipt.json`);
await dialog.getByRole('button', { name: 'Replace my data' }).click();
await dialog.waitFor({ state: 'hidden', timeout: 15000 });
await saved(newTab);
await oldTab.getByTestId('replaced-by-newer-tab').waitFor({ timeout: 10000 });
check(true, 'the older tab says "StockPilot was updated in another tab"');
const raised = await readKv(newTab, 'data:real');
check(raised.version === 3, `the database is now version 3 (is ${raised.version})`);
check(raised.value.lots?.[0]?.method === 'price_paid' && raised.value.lots[0].lines.map((l) => l.pricePaid).join() === '10,30', 'it holds the lot, split by price paid, with both prices');
await newTab.goto(`${ORIGIN}/new/#/inventory/lots`);
await newTab.getByTestId('lot-card').first().click();
await newTab.getByText('Northside Thrift · Split by price paid').waitFor({ timeout: 10000 });
check(true, 'the saving tab shows the lot as split by price paid');
check(!(await newTab.getByTestId('replaced-by-newer-tab').count()) && !(await newTab.getByTestId('waiting-for-old-tab').count()), 'the saving tab carries on normally');

// The older tab can't write any more: its Reload button is all it offers.
await oldTab.reload();
await oldTab.getByText(/saved by a newer version of StockPilot/).waitFor({ timeout: 10000 });
check(true, 'reloading the older tab shows "saved by a newer version", not an empty session');

// 11. Another tab of this build keeps working with the new lot.
log('11. a second tab of this build');
await secondTab.goto(`${ORIGIN}/new/#/inventory/lots`);
await secondTab.getByText('Thrift store receipt').first().waitFor({ timeout: 10000 });
check(!(await secondTab.getByTestId('replaced-by-newer-tab').count()), 'the second tab followed the upgrade (no "updated in another tab")');
await secondTab.goto(`${ORIGIN}/new/#/inventory`);
await addItemIn(secondTab, 'Saved by the second tab at version 3');
const both = await readKv(secondTab, 'data:real');
check(both.version === 3 && both.value.items.some((i) => i.name === 'Saved by the second tab at version 3') && both.value.lots.length === 1, 'its save lands at version 3, beside the lot');
await newTab.goto(`${ORIGIN}/new/#/inventory`);
await newTab.getByText('Saved by the second tab at version 3').first().waitFor({ timeout: 10000 });
check(true, 'the first tab sees the second tab’s save');

// 9. The older build loaded afterwards.
log('9. the older build opens again');
const oldAgain = await newPage(a, 'old again');
await oldAgain.goto(`${ORIGIN}/old/`);
await oldAgain.getByText(/saved by a newer version of StockPilot/).waitFor({ timeout: 10000 });
check(!(await oldAgain.getByRole('heading', { name: 'How will you be using StockPilot?' }).count()), 'it shows "saved by a newer version", not a first-run screen or an empty session');
const untouched = await readKv(newTab, 'data:real');
check(JSON.stringify(untouched) === JSON.stringify(both), 'the stored records are exactly as this build left them');
await oldAgain.close();

// ---------------------------------------------------------------------------------------------------
log('10. another profile: this build used without price paid, then the older build');
const b = await newContext();
const plain = await newPage(b, 'plain new tab');
await plain.goto(`${ORIGIN}/new/version.json`);
await seed(plain);
await open(plain, `${ORIGIN}/new/#/inventory`);
await addItemIn(plain, 'Saved by this build, no price paid');
check((await readKv(plain, 'data:real')).version === 2, 'the database stays at version 2');
await plain.close();
const back = await newPage(b, 'older build after');
await open(back, `${ORIGIN}/old/#/inventory`);
await back.getByText('Saved by this build, no price paid').first().waitFor({ timeout: 10000 });
check(true, 'the older build opens it with the record');
await addItemIn(back, 'Saved by the older build afterwards');
const later = await readKv(back, 'data:real');
check(later.version === 2 && later.value.items.length === 2, 'and can keep saving at version 2');

for (const ctx of contexts) await ctx.close();
server.close();
// Builds up to 12e628e keep listening to other tabs after letting go, and each save there makes the
// older tab try to read the closed database. Harmless (it can't write, and it shows Reload); fixed in
// this build. Reported, not counted.
const known = errors.filter((e) => /^old tab: .*connection is closing/.test(e));
if (known.length) log(`  note: the older tab logged ${known.length} "connection is closing" error(s) after letting go (known, harmless)`);
problems.push(...errors.filter((e) => !known.includes(e)).map((e) => `page error: ${e}`));
log(problems.length ? `PROBLEMS (${problems.length}):\n${problems.join('\n')}` : 'PRICE-PAID GUARD CHECK PASSED');
process.exit(problems.length ? 1 : 0);
