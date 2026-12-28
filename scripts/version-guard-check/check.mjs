// Version guard check (run by run.sh). One origin serves the Oct 2026 release at /old/ and this build
// at /new/, so both share one IndexedDB, as two tabs do during a real update. Everything happens in
// a throwaway browser profile with made-up records.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const S = process.env.WORK;
const PORT = 4182;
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

/** Resolves when any StockPilot tab reports a save (both versions post "data" after a successful write). */
const nextSave = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const ch = new BroadcastChannel('stockpilot-sync');
    ch.onmessage = (e) => { if (e.data?.kind === 'data') { ch.close(); resolve(true); } };
  }));

async function addItemIn(page, name) {
  // "Add your first item" on an empty list (both versions), "Add item" otherwise.
  await page.getByRole('button', { name: /^Add (your first )?item$/ }).first().click();
  const form = page.getByTestId('item-form');
  await form.getByLabel('Item name').fill(name);
  await form.getByRole('textbox', { name: 'Quantity', exact: true }).fill('1');
  await form.getByLabel('Cost per item').fill('5');
  await form.getByRole('button', { name: 'Add item' }).click();
  await form.waitFor({ state: 'hidden' });
}

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sp-guard-')));
// On a crash, save a screenshot of every tab to DEBUG_DIR (if set) before exiting.
process.on('uncaughtException', async (e) => {
  console.error(e);
  if (process.env.DEBUG_DIR) {
    for (const [i, p] of ctx.pages().entries()) await p.screenshot({ path: `${process.env.DEBUG_DIR}/tab-${i}.png` }).catch(() => {});
  }
  process.exit(1);
});
const errors = [];
const watch = (page, label) => page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));

// 1. The old release, with records of its own (written in its format, at database version 1).
log('1. old release, with its own records');
const oldTab = ctx.pages()[0] ?? (await ctx.newPage());
watch(oldTab, 'old tab');
await oldTab.goto(`${ORIGIN}/old/`);
await oldTab.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('stockpilot');
  open.onupgradeneeded = () => {
    open.result.createObjectStore('kv');
    open.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
  };
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ onboarded: true, mode: 'reseller' }, 'settings');
    tx.objectStore('kv').put({ schemaVersion: 1, items: [], sales: [], adjustments: [], countDraft: null, countHistory: [], snapshots: [] }, 'data:real');
    tx.oncomplete = () => { open.result.close(); resolve(true); };
  };
}));
await oldTab.reload();
await oldTab.goto(`${ORIGIN}/old/#/inventory`);
await addItemIn(oldTab, 'Saved by the old release');
await oldTab.getByText('Saved by the old release').first().waitFor();
const before = await readKv(oldTab, 'data:real');
check(before.version === 1 && before.value.items.length === 1, 'the old release saved its record at database version 1');

// 2. The new version opens while the old tab is still open: it must wait, not run alongside it.
log('2. new version opens while the old tab is open');
const newTab = await ctx.newPage();
watch(newTab, 'new tab');
await newTab.goto(`${ORIGIN}/new/`);
await newTab.getByTestId('waiting-for-old-tab').waitFor({ timeout: 10000 });
check(await newTab.getByRole('heading', { name: 'Close your other StockPilot tabs' }).isVisible(), 'the new tab waits and asks to close the old tab');

// The old tab keeps working meanwhile, and its last change must not be lost.
const saved = nextSave(newTab);
await addItemIn(oldTab, 'Last edit in the old tab');
await saved;
check(true, 'the old tab could still save while open');

// 3. Close the old tab: the new version opens by itself, with everything.
log('3. old tab closed');
await oldTab.close();
await newTab.getByTestId('waiting-for-old-tab').waitFor({ state: 'detached', timeout: 10000 });
const welcome = newTab.getByTestId('tour-welcome-skip');
if (await welcome.isVisible().catch(() => false)) await welcome.click();
await newTab.goto(`${ORIGIN}/new/#/inventory`);
await newTab.getByText('Last edit in the old tab').first().waitFor({ timeout: 10000 });
check(await newTab.getByText('Saved by the old release').first().isVisible(), 'the new version shows both of the old tab’s records');

// The new version saves records the old one doesn't know about.
await addItemIn(newTab, 'Saved by the new version');
await newTab.waitForFunction(() => !document.documentElement.hasAttribute('data-saving'));
const afterNew = await readKv(newTab, 'data:real');
check(afterNew.version === 2, `the database is now version 2 (is ${afterNew.version})`);
check(afterNew.value.items.length === 3 && Boolean(afterNew.value.inventoryLedger), 'three items and the new-only inventory ledger are saved');

// 4. The old release opens again (an old bookmark, a cached copy, a rollback): it can't touch the records.
log('4. old release opens again');
const oldAgain = await ctx.newPage();
watch(oldAgain, 'old again');
await oldAgain.goto(`${ORIGIN}/old/`);
await oldAgain.getByRole('heading', { level: 1 }).first().waitFor();
// It can't open the database, so it starts as if new (its in-memory fallback): nothing it does is stored.
check(await oldAgain.getByRole('heading', { name: 'How will you be using StockPilot?' }).isVisible(), 'the old release can’t open the records (it shows its first-run screen)');
check(!(await oldAgain.getByText('Saved by the new version').count()), 'the old release can’t read the new records');
await oldAgain.close();
const afterOld = await readKv(newTab, 'data:real');
check(JSON.stringify(afterOld.value) === JSON.stringify(afterNew.value), 'the stored records are exactly as the new version left them');
check(await newTab.getByText('Saved by the new version').first().isVisible(), 'the new tab is unaffected');

// 5. Two tabs of the new version work side by side.
log('5. a second tab of the new version');
const second = await ctx.newPage();
watch(second, 'second new tab');
await second.goto(`${ORIGIN}/new/#/inventory`);
await second.getByText('Saved by the new version').first().waitFor({ timeout: 10000 });
check(!(await second.getByTestId('waiting-for-old-tab').count()), 'a second tab of the same version doesn’t wait');

// 6. A future version (database version 4, newer than this build knows) opens: these tabs let go and ask for a reload.
log('6. a newer version takes over');
const future = await ctx.newPage();
await future.goto(`${ORIGIN}/new/version.json`);
const v4 = await future.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('stockpilot', 4);
  open.onerror = () => reject(open.error);
  open.onblocked = () => resolve('blocked');
  open.onsuccess = () => { const v = open.result.version; open.result.close(); resolve(v); };
}));
check(v4 === 4, `the newer version opened without waiting (got ${v4})`);
for (const [label, p] of [['first new tab', newTab], ['second new tab', second]]) {
  await p.getByTestId('replaced-by-newer-tab').waitFor({ timeout: 10000 });
  check(true, `${label} shows "StockPilot was updated in another tab"`);
}

await ctx.close();
server.close();
if (errors.length) problems.push(...errors.map((e) => `page error: ${e}`));
log(problems.length ? `PROBLEMS (${problems.length}):\n${problems.join('\n')}` : 'VERSION GUARD CHECK PASSED');
process.exit(problems.length ? 1 : 0);
