// Upgrade check: data saved by the live (Oct 28) version opens unchanged in the new version,
// on the same origin and browser profile; an old backup file restores too.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const S = process.env.WORK; // set by run.sh: holds old/, new-dist/ and old-data.json
const PORT = 4180;
const URL = `http://localhost:${PORT}/`;
const old = JSON.parse(readFileSync(`${S}/old-data.json`, 'utf8'));
const problems = [];
const log = (...a) => console.log(...a);

function serve(cwd, outDir) {
  const p = spawn('npx', ['vite', 'preview', '--outDir', outDir, '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd, stdio: 'pipe', detached: true });
  p.stderr.on('data', (d) => log('[preview]', String(d).trim()));
  return new Promise((resolve) => {
    p.stdout.on('data', (d) => { if (String(d).includes(String(PORT))) resolve(p); });
  });
}
const stop = (p) => new Promise((r) => { p.on('exit', () => setTimeout(r, 500)); process.kill(-p.pid, 'SIGTERM'); });

const idb = (page, op, key, value) =>
  page.evaluate(([op, key, value]) => new Promise((resolve, reject) => {
    const open = indexedDB.open('stockpilot'); // whatever version is there (1, or 2 after the version guard)
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', op === 'get' ? 'readonly' : 'readwrite');
      const req = op === 'get' ? tx.objectStore('kv').get(key) : tx.objectStore('kv').put(value, key);
      req.onsuccess = () => { const r = req.result; open.result.close(); resolve(op === 'get' ? r : true); };
      req.onerror = () => reject(req.error);
    };
  }), [op, key, value]);

/** Every field the old record had is still there with the same value (new fields may be added). */
function compare(label, oldList, newList) {
  const byId = new Map(newList.map((r) => [r.id, r]));
  let fields = 0;
  for (const o of oldList) {
    const n = byId.get(o.id);
    if (!n) { problems.push(`${label} ${o.id}: missing`); continue; }
    for (const [k, v] of Object.entries(o)) {
      fields++;
      if (JSON.stringify(n[k]) !== JSON.stringify(v)) problems.push(`${label} ${o.id}.${k}: ${JSON.stringify(v)} → ${JSON.stringify(n[k])}`);
    }
  }
  log(`  ${label}: ${oldList.length} old records, ${fields} fields compared`);
}
function compareAll(stage, data) {
  log(stage);
  for (const key of ['items', 'sales', 'adjustments', 'countHistory']) compare(`${stage}/${key}`, old.data[key], data[key] ?? []);
  const oldSnaps = JSON.stringify(old.data.snapshots), newSnaps = JSON.stringify((data.snapshots ?? []).slice(0, old.data.snapshots.length));
  if (oldSnaps !== newSnaps) problems.push(`${stage}/snapshots differ`);
}

const waitSaved = (page) => page.waitForFunction(() => !document.documentElement.hasAttribute('data-saving'));

// 1. The live version, with its own data.
const profile = mkdtempSync(join(tmpdir(), 'sp-upgrade-'));
log('starting live version…');
let server = await serve(`${S}/old`, 'dist');
log('served; launching browser…');
let ctx = await chromium.launchPersistentContext(profile);
log('browser up');
let page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto(URL);
log('page loaded');
await idb(page, 'put', 'settings', old.settings);
log('settings written');
await idb(page, 'put', 'data:real', old.data);
await page.reload();
await page.goto(`${URL}#/inventory`);
await page.getByText(old.data.items[0].name).first().waitFor({ timeout: 10000 });
log('live version shows its data:', old.data.items[0].name);
const savedByOld = await idb(page, 'get', 'data:real');
await ctx.close();
await stop(server);

// 2. The new version, same origin, same profile.
server = await serve(process.env.REPO, `${S}/new-dist`);
ctx = await chromium.launchPersistentContext(profile);
page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.getByRole('heading', { level: 1 }).first().waitFor();
const welcome = page.getByTestId('tour-welcome-skip');
if (await welcome.isVisible().catch(() => false)) await welcome.click();
await page.goto(`${URL}#/inventory`);
await page.getByText(`${old.data.items.length} items`).first().waitFor({ timeout: 10000 });
log(`new version lists ${old.data.items.length} items`);
const loaded = await idb(page, 'get', 'data:real');
compareAll('after opening (nothing saved yet)', loaded);
if (JSON.stringify(loaded) !== JSON.stringify(savedByOld)) problems.push('opening the new version rewrote the stored data before any change');

// A change in the new version, then everything old must still be there.
await page.getByRole('button', { name: 'Add item' }).first().click();
const form = page.getByTestId('item-form');
await form.getByLabel('Item name').fill('Upgrade check item');
await form.getByRole('textbox', { name: 'Quantity', exact: true }).fill('1');
await form.getByLabel('Cost per item').fill('5');
await form.getByRole('button', { name: 'Add item' }).click();
await form.waitFor({ state: 'hidden' });
await page.getByText('Upgrade check item').first().waitFor();
await waitSaved(page);
const changed = await idb(page, 'get', 'data:real');
compareAll('after a change in the new version', changed);
if (!changed.items.some((i) => i.name === 'Upgrade check item')) problems.push('new item not saved');
const settings = await idb(page, 'get', 'settings');
if (settings.mode !== 'business' || settings.onboarded !== true) problems.push(`settings changed: mode ${settings.mode}, onboarded ${settings.onboarded}`);
await ctx.close();

// 3. An old backup file restores in the new version (fresh profile, onboarding → Restore).
ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sp-restore-')));
page = ctx.pages()[0] ?? (await ctx.newPage());
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.getByTestId('onboarding-restore').getByRole('button', { name: 'Restore a backup' }).click();
const dialog = page.getByTestId('restore-dialog');
await dialog.getByTestId('restore-file').setInputFiles({ name: 'old-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old.backup)) });
await dialog.getByRole('button', { name: 'Replace my data' }).click();
await page.getByRole('heading', { level: 1 }).first().waitFor();
await waitSaved(page);
compareAll('old backup restored', await idb(page, 'get', 'data:real'));
await ctx.close();
await stop(server);

if (errors.length) problems.push(...errors.map((e) => `page error: ${e}`));
log(problems.length ? `PROBLEMS (${problems.length}):\n${problems.slice(0, 40).join('\n')}` : 'UPGRADE CHECK PASSED: no differences');
process.exit(problems.length ? 1 : 0);
