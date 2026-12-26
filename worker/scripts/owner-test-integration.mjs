// Checks the owner-only AI test Worker (wrangler.owner-test.toml) in Cloudflare's local runtime
// (workerd via `wrangler dev`), with a fake Anthropic API on this machine: nothing is deployed and
// nothing is billed. Two runs:
//   1. exactly as shipped: AI must be off and the fake AI must receive nothing;
//   2. with AI switched on locally: the $10 safeguards (per-code cap, per-minute limit across codes,
//      emergency pause, usage report, admin CLI) in the real runtime with the real Durable Object.
//
//   npm run test:owner-test

import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const workerDir = join(here, '..');
const PORT = 8798;
const ADMIN = 'owner-test-admin-token-0123456789abcdef';
const base = `http://127.0.0.1:${PORT}`;

// --- Fake Anthropic Messages API: answers scans and AI questions, records every call ---------
const seen = [];
/** When set, the fake API refuses every request with this status and body (the account can't pay). */
let refuse = null;
const mock = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const params = JSON.parse(body || '{}');
    seen.push(params);
    if (refuse) {
      res.writeHead(refuse.status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(refuse.body));
    }
    const isScan = Array.isArray(params.messages?.[0]?.content) && params.messages[0].content.some((b) => b.type === 'image');
    const answer = isScan
      ? { status: 'identified', name: 'Desk lamp', brand: null, model: null, category: 'Home', description: 'A black desk lamp.', condition: 'good', condition_notes: null, confidence: 'medium', notes: null }
      : { intent: 'realized_profit', period: 'last_month' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_owner_test', type: 'message', role: 'assistant', model: params.model,
      content: [{ type: 'text', text: JSON.stringify(answer) }],
      stop_reason: 'end_turn', stop_sequence: null,
      // 3,000 in / 400 out on Sonnet: $0.006 + $0.004 = $0.01 a request.
      usage: { input_tokens: 3000, output_tokens: 400 },
    }));
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const mockUrl = `http://127.0.0.1:${mock.address().port}`;

const assetsDir = join(workerDir, '..', 'dist-ai-owner');
if (!existsSync(assetsDir)) {
  mkdirSync(assetsDir, { recursive: true });
  writeFileSync(join(assetsDir, 'index.html'), '<!doctype html><title>owner test placeholder</title>');
}

const failures = [];
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : ` ${extra}`}`);
  if (!ok) failures.push(name);
};

/** Starts `wrangler dev` with the owner-test config and extra --var settings; returns a stop function. */
async function startWorker(vars) {
  const persist = mkdtempSync(join(tmpdir(), 'owner-test-'));
  const proc = spawn(
    'npx',
    ['wrangler', 'dev', '-c', 'wrangler.owner-test.toml', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', persist,
      ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
    { cwd: workerDir, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  let output = '';
  proc.stdout.on('data', (d) => (output += d));
  proc.stderr.on('data', (d) => (output += d));
  const stop = async () => {
    try {
      process.kill(-proc.pid, 'SIGTERM');
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
    rmSync(persist, { recursive: true, force: true });
  };
  process.on('exit', () => {
    try {
      process.kill(-proc.pid, 'SIGKILL');
    } catch {}
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return { stop, output: () => output };
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  await stop();
  throw new Error(`wrangler dev did not start:\n${output.slice(-3000)}`);
}

const image = (() => {
  // A 1600 × 1200 JPEG header plus padding: enough for the Worker's checks.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 1200 >> 8, 1200 & 0xff, 1600 >> 8, 1600 & 0xff, 0x03, ...new Array(9).fill(0)];
  const buf = Buffer.alloc(4096, 0x11);
  buf.set([0xff, 0xd8, ...app0, ...sof0]);
  return buf.toString('base64');
})();
const scan = (code) => fetch(`${base}/v1/scan`, { method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
const ask = (code) =>
  fetch(`${base}/v1/assistant`, { method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'interpret', question: 'What did I make last month?' }) });
const admin = (path, body) =>
  fetch(`${base}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${ADMIN}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const errorCode = async (res) => (await res.json()).error?.code;
const cli = (...cmd) => execFileSync('node', [join(here, 'admin.mjs'), ...cmd], { env: { ...process.env, SCANNER_URL: base, SCANNER_ADMIN_TOKEN: ADMIN }, encoding: 'utf8' });

let worker;
try {
  // --- 1. As shipped: AI off, no key -------------------------------------------------------
  worker = await startWorker({});
  const health = await (await fetch(`${base}/health`)).json();
  check('as shipped, AI is off', health.scanner === 'unavailable' && health.model === 'claude-sonnet-5-6', JSON.stringify(health));
  const off = await scan('SP-AAAAA-AAAAA-AAAAA-AAAAA');
  check('as shipped, a scan is refused as unavailable', off.status === 503 && (await errorCode(off)) === 'scanner_unavailable');
  const page = await fetch(`${base}/`);
  check('the owner build is served from the same address', page.ok && (await page.text()).includes('<'));
  check('as shipped, the fake AI received nothing', seen.length === 0, `${seen.length} calls`);
  await worker.stop();

  // --- 2. Switched on locally, with the owner-test limits --------------------------------------
  // The cap per code is lowered to $0.05 so it is reached in a few requests (each reserves the
  // worst case, $0.0348, and settles at $0.01).
  worker = await startWorker({
    SCANNER_ENABLED: 'true',
    ANTHROPIC_API_KEY: 'sk-ant-owner-test-fake',
    ANTHROPIC_BASE_URL: mockUrl,
    CODE_PEPPER: 'owner-test-pepper-0123456789abcdef01234',
    ADMIN_TOKEN: ADMIN,
    MONTHLY_BUDGET_PER_CODE_USD: '0.05',
  });
  const usage0 = await (await admin('/admin/usage')).json();
  check(
    'switched on: the shipped limits are in force',
    usage0.scanner.ready === true && usage0.monthlyBudgetMicros === 10_000_000 && usage0.monthlyPerCodeMicros === 50_000 && usage0.dailyGlobalLimit === 60,
    JSON.stringify({ ready: usage0.scanner.ready, budget: usage0.monthlyBudgetMicros, perCode: usage0.monthlyPerCodeMicros, problems: usage0.scanner.problems }),
  );

  const phone = (await (await admin('/admin/codes', { label: 'Owner phone' })).json()).code;
  const first = await scan(phone);
  check('a scan works and fills the suggestion', first.status === 200 && (await first.json()).result?.name === 'Desk lamp');
  const second = await ask(phone);
  check('an AI answer works on the same code', second.status === 200);
  // Spent $0.02; one more reservation ($0.0348) would pass $0.05.
  const capped = await scan(phone);
  check('the per-code monthly cap stops this code', capped.status === 429 && (await errorCode(capped)) === 'code_monthly_budget');

  const laptop = (await (await admin('/admin/codes', { label: 'Owner laptop' })).json()).code;
  check('another code still works', (await scan(laptop)).status === 200);

  const callsBeforePause = seen.length;
  const pauseOut = cli('pause', 'Integration check');
  check('admin CLI pauses AI', /PAUSED \(Integration check\)/.test(pauseOut), pauseOut);
  const paused = await scan(laptop);
  const pausedAsk = await ask(laptop);
  check('while paused, scans and AI answers are refused and never reach the AI', paused.status === 503 && (await errorCode(paused)) === 'paused' && pausedAsk.status === 503 && seen.length === callsBeforePause);
  const pausedStatus = await fetch(`${base}/v1/status`, { headers: { Authorization: `Bearer ${laptop}` } });
  check('while paused, "Check code" says so', pausedStatus.status === 503 && (await errorCode(pausedStatus)) === 'paused');
  const usageOut = cli('usage');
  check('admin CLI usage shows the pause, the codes and the purposes', /WARNING: AI is paused: Integration check/.test(usageOut) && usageOut.includes('Owner phone') && /scan\s+\d+ requests/.test(usageOut) && /interpret\s+1 requests/.test(usageOut), usageOut);
  cli('resume');
  check('after resume, AI works again', (await scan(laptop)).status === 200);

  // The AI account can't pay: the workspace's own spend limit (as Anthropic documents it), then a
  // billing error. A plain, non-retryable message; nothing charged; the scan given back.
  const tablet = (await (await admin('/admin/codes', { label: 'Owner tablet' })).json()).code;
  const refusals = [
    { status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.' }, request_id: 'req_fake' } },
    { status: 402, body: { type: 'error', error: { type: 'billing_error', message: 'There is an issue with your billing.' }, request_id: 'req_fake' } },
  ];
  for (const r of refusals) {
    refuse = r;
    const spentBefore = (await (await admin('/admin/usage')).json()).spentMicros;
    const refused = await scan(tablet);
    const refusedBody = await refused.json();
    const spentAfter = (await (await admin('/admin/usage')).json()).spentMicros;
    const left = await (await fetch(`${base}/v1/status`, { headers: { Authorization: `Bearer ${tablet}` } })).json();
    check(
      `AI account can't pay (${r.status} ${r.body.error.type}): said plainly, nothing charged, scan given back`,
      refused.status === 503 && refusedBody.error?.code === 'ai_account_limit' && /spending limit or run out of credit/.test(refusedBody.error?.message ?? '') && spentAfter === spentBefore && left.scansLeftToday === 25,
      JSON.stringify({ status: refused.status, body: refusedBody, spentBefore, spentAfter, left }),
    );
  }
  refuse = null;

  // 8 a minute across every code. One scan each on 10 new codes, so no per-code limit is reached:
  // at least 2 are refused even if a new minute has just started.
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await (await admin('/admin/codes', { label: `Burst ${i}` })).json()).code);
  const burst = await Promise.all(codes.map((c) => scan(c)).map(async (p) => {
    const r = await p;
    return { status: r.status, code: r.status === 200 ? null : await errorCode(r) };
  }));
  check(
    'the per-minute limit across all codes refuses the excess',
    burst.filter((b) => b.code === 'global_rate_limited').length >= 2 && burst.filter((b) => b.status === 200).length <= 8 && burst.every((b) => b.status === 200 || b.code === 'global_rate_limited'),
    JSON.stringify(burst),
  );

  const usage = await (await admin('/admin/usage')).json();
  const phoneRow = usage.perCode.find((c) => c.label === 'Owner phone');
  check('usage: the phone code spent its two requests, nothing left in flight', phoneRow?.spentMicros === 20_000 && usage.reservedMicros === 0, JSON.stringify(usage.perCode));
  check('usage: scans and AI answers are reported separately', usage.byMode.some((m) => m.mode === 'scan') && usage.byMode.some((m) => m.mode === 'interpret' && m.requests === 1), JSON.stringify(usage.byMode));
  check('usage: the month stays far under the $10 budget', usage.spentMicros < 200_000 && usage.percentUsed < 5, JSON.stringify({ spent: usage.spentMicros, pct: usage.percentUsed }));
  check('every AI call asked for the configured model', seen.every((p) => p.model === 'claude-sonnet-5-6'), JSON.stringify(seen.map((p) => p.model)));
} catch (e) {
  failures.push(String(e));
  console.error(e);
  if (worker) console.error(worker.output().slice(-3000));
} finally {
  if (worker) await worker.stop();
  mock.close();
}

if (failures.length) {
  console.error(`\n${failures.length} owner-test check(s) failed.`);
  process.exit(1);
}
console.log('\nAll owner-test checks passed (local runtime, fake AI, nothing deployed or billed).');
process.exit(0);
