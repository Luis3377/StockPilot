// The owner AI test's spending safeguards: a cap per invite code, a limit per minute across
// every code, the emergency pause, the usage report and its warnings. All with a fake AI client:
// nothing here reaches a real AI provider.

import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { interpretMessage } from '../src/claude';
import { loadConfig, worstCaseMicros, type ConfigEnv, type Limits } from '../src/config';
import { handleRequest, type HandlerDeps } from '../src/handler';
import { LedgerCore, type SqlLike } from '../src/ledgerCore';
import { asyncLedger, fakeClient, fakeJpegBase64, fakeMessage, memorySql, SNEAKERS } from './helpers';

const ADMIN = 'a'.repeat(48);
const PEPPER = 'p'.repeat(48);
const NOW = Date.UTC(2026, 11, 10, 15); // 10 Dec 2026, 15:00 UTC
const WORST = worstCaseMicros('claude-sonnet-5-5'); // 34,750 µ$ reserved per scan
const ACTUAL = 3000 * 2 + 400 * 10; // what each fake scan reports: 10,000 µ$

const base: Limits = {
  dailyPerCode: 100,
  dailyGlobal: 1000,
  perMinutePerCode: 100,
  perMinuteGlobal: null,
  monthlyBudgetMicros: 10_000_000,
  monthlyPerCodeMicros: null,
};

function ledger(sql: SqlLike = memorySql()) {
  const core = new LedgerCore(sql);
  let n = 0;
  const code = (label: string, hash = `hash-${label}`) => {
    core.createCode({ id: `code-${label}`, hash, label, dailyLimit: 100, expiresAt: NOW + 30 * 86_400_000, now: NOW });
    return hash;
  };
  const begin = (hash: string, limits: Limits, now = NOW) =>
    core.beginScan({ codeHash: hash, clientKey: 'client', reservationId: `r${++n}`, estimateMicros: WORST, limits, now });
  return { core, code, begin, sql };
}

describe('config for the new safeguards', () => {
  const env = { ANTHROPIC_API_KEY: 'k', CODE_PEPPER: PEPPER };
  it('leaves them off unless set, so an existing setup behaves exactly as before', () => {
    const c = loadConfig(env);
    expect(c.enabled).toBe(true);
    expect(c.limits).toMatchObject({ perMinuteGlobal: null, monthlyPerCodeMicros: null, monthlyBudgetMicros: 10_000_000 });
  });
  it('reads a per-code monthly cap and a per-minute limit across every code', () => {
    const c = loadConfig({ ...env, MONTHLY_BUDGET_PER_CODE_USD: '2.50', SCANS_PER_MINUTE_GLOBAL: '8' });
    expect(c.limits).toMatchObject({ monthlyPerCodeMicros: 2_500_000, perMinuteGlobal: 8 });
  });
  it('switches AI off for a typo instead of guessing', () => {
    for (const bad of ['ten', '-1', '1,000', '101', '2.505']) {
      const c = loadConfig({ ...env, MONTHLY_BUDGET_PER_CODE_USD: bad });
      expect(c.enabled, bad).toBe(false);
      expect(c.problems.join(), bad).toMatch(/MONTHLY_BUDGET_PER_CODE_USD/);
    }
    for (const bad of ['0', 'many', '-3', '1.5']) {
      const c = loadConfig({ ...env, SCANS_PER_MINUTE_GLOBAL: bad });
      expect(c.enabled, bad).toBe(false);
      expect(c.problems.join(), bad).toMatch(/SCANS_PER_MINUTE_GLOBAL/);
    }
  });
  it('knows the current Sonnet and Opus (5.6) at their published prices', () => {
    expect(loadConfig({ ...env, SCAN_MODEL: 'claude-sonnet-5-6' })).toMatchObject({ enabled: true, model: 'claude-sonnet-5-6' });
    expect(loadConfig({ ...env, SCAN_MODEL: 'claude-opus-5-6' })).toMatchObject({ enabled: true, model: 'claude-opus-5-6' });
    expect(worstCaseMicros('claude-sonnet-5-6')).toBe(worstCaseMicros('claude-sonnet-5-5'));
    expect(worstCaseMicros('claude-opus-5-6')).toBe(worstCaseMicros('claude-opus-5-5'));
  });
});

describe('monthly cap per invite code', () => {
  const limits = { ...base, monthlyPerCodeMicros: 100_000 }; // $0.10 a code

  it('stops one code at its cap while others keep working, counting reservations too', () => {
    const t = ledger();
    const a = t.code('a');
    const b = t.code('b');
    // 100,000 covers two worst-case reservations (69,500) but not three (104,250).
    const first = t.begin(a, limits);
    const second = t.begin(a, limits);
    expect(first.ok && second.ok).toBe(true);
    expect(t.begin(a, limits)).toEqual({ ok: false, error: 'code_monthly_budget' });
    expect(t.begin(b, limits).ok).toBe(true);
    // Settling at the real cost frees room: 2 × 10,000 spent + 34,750 reserved ≤ 100,000.
    if (first.ok) t.core.finishScan({ reservationId: first.reservationId, actualMicros: ACTUAL, refundScan: false });
    if (second.ok) t.core.finishScan({ reservationId: second.reservationId, actualMicros: ACTUAL, refundScan: false });
    expect(t.begin(a, limits).ok).toBe(true);
  });

  it('never lets one code go over its cap, however many requests arrive at once', () => {
    const t = ledger();
    const a = t.code('a');
    const results = Array.from({ length: 50 }, () => t.begin(a, limits));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    const usage = t.core.usage(NOW, limits);
    expect(usage.perCode[0]).toMatchObject({ label: 'a', reservedMicros: 2 * WORST, spentMicros: 0, capMicros: 100_000 });
  });

  it('charges an abandoned request to its code, and starts each month afresh', () => {
    const t = ledger();
    const a = t.code('a');
    expect(t.begin(a, limits).ok).toBe(true);
    // Eleven minutes later the reservation is charged in full (the Worker may have been killed).
    t.begin(t.code('b'), limits, NOW + 11 * 60_000);
    expect(t.core.usage(NOW + 11 * 60_000, limits).perCode.find((c) => c.label === 'a')).toMatchObject({ spentMicros: WORST, reservedMicros: 0 });
    const nextMonth = Date.UTC(2027, 0, 2, 12);
    expect(t.begin(a, limits, nextMonth).ok).toBe(true);
    expect(t.begin(a, limits, nextMonth).ok).toBe(true);
    expect(t.begin(a, limits, nextMonth)).toEqual({ ok: false, error: 'code_monthly_budget' });
  });

  it('is checked after the shared budget: the shared budget always wins', () => {
    const t = ledger();
    const a = t.code('a');
    expect(t.begin(a, { ...limits, monthlyBudgetMicros: 10_000 })).toEqual({ ok: false, error: 'budget_exhausted' });
  });
});

describe('per-minute limit across every code', () => {
  it('refuses the request over the limit with the seconds to wait, then allows the next minute', () => {
    const t = ledger();
    const limits = { ...base, perMinuteGlobal: 3 };
    const codes = ['a', 'b', 'c', 'd'].map((l) => t.code(l));
    expect(codes.slice(0, 3).map((c) => t.begin(c, limits).ok)).toEqual([true, true, true]);
    expect(t.begin(codes[3], limits)).toEqual({ ok: false, error: 'global_rate_limited', retryAfterSeconds: 60 });
    expect(t.begin(codes[3], limits, NOW + 60_000).ok).toBe(true);
  });
  it('does nothing when not set', () => {
    const t = ledger();
    const codes = Array.from({ length: 20 }, (_, i) => t.code(`c${i}`));
    expect(codes.every((c) => t.begin(c, base).ok)).toBe(true);
  });
});

describe('emergency pause', () => {
  it('refuses every request and code check without counting or reserving anything', () => {
    const t = ledger();
    const a = t.code('a');
    t.core.pause('Testing the off switch', NOW);
    expect(t.begin(a, base)).toEqual({ ok: false, error: 'paused' });
    expect(t.core.status({ codeHash: a, clientKey: 'client', now: NOW })).toEqual({ ok: false, error: 'paused' });
    const usage = t.core.usage(NOW, base);
    expect(usage).toMatchObject({ scansToday: 0, reservedMicros: 0, paused: { paused: true, reason: 'Testing the off switch', since: NOW } });
    expect(usage.warnings[0]).toBe('AI is paused: Testing the off switch.');
    t.core.resume();
    expect(t.begin(a, base).ok).toBe(true);
  });
  it('stays on when the ledger restarts (it is stored, not held in memory)', () => {
    const sql = memorySql();
    const first = ledger(sql);
    first.code('a');
    first.core.pause('', NOW);
    const restarted = new LedgerCore(sql);
    expect(restarted.pauseState()).toEqual({ paused: true, reason: null, since: NOW });
    expect(restarted.beginScan({ codeHash: 'hash-a', clientKey: 'k', reservationId: 'x', estimateMicros: WORST, limits: base, now: NOW })).toEqual({ ok: false, error: 'paused' });
  });
});

describe('usage report', () => {
  it('shows spend per code and per purpose, the last days, the share used and a projection', () => {
    const t = ledger();
    const a = t.code('Owner phone');
    const b = t.code('Owner laptop');
    const settle = (hash: string, mode: 'scan' | 'interpret' | 'explain', micros: number, now = NOW) => {
      const r = t.begin(hash, base, now);
      if (!r.ok) throw new Error(r.error);
      t.core.finishScan({ reservationId: r.reservationId, actualMicros: micros, refundScan: false, mode });
    };
    settle(a, 'scan', 12_000);
    settle(a, 'scan', 11_000, NOW - 86_400_000);
    settle(a, 'interpret', 1_000);
    settle(b, 'explain', 2_000);
    const u = t.core.usage(NOW, base);
    expect(u.spentMicros).toBe(26_000);
    expect(u.perCode).toEqual([
      { codeId: 'code-Owner phone', label: 'Owner phone', spentMicros: 24_000, reservedMicros: 0, capMicros: null },
      { codeId: 'code-Owner laptop', label: 'Owner laptop', spentMicros: 2_000, reservedMicros: 0, capMicros: null },
    ]);
    expect(u.byMode).toEqual([
      { mode: 'explain', requests: 1, spentMicros: 2_000 },
      { mode: 'interpret', requests: 1, spentMicros: 1_000 },
      { mode: 'scan', requests: 2, spentMicros: 23_000 },
    ]);
    expect(u.days).toEqual([
      { day: '2026-12-09', requests: 1, spentMicros: 11_000 },
      { day: '2026-12-10', requests: 3, spentMicros: 15_000 },
    ]);
    expect(u.percentUsed).toBe(0.3);
    // 26,000 in 9 days 15 hours of a 31-day month → about 83,700 by month end.
    expect(u.projectedMonthMicros).toBeGreaterThan(83_000);
    expect(u.projectedMonthMicros).toBeLessThan(84_500);
    expect(u.warnings).toEqual([]);
  });

  it('warns at 50%, 80% and 95% of the budget, when the pace would run it out, and near a code’s cap', () => {
    const t = ledger();
    const a = t.code('a');
    const limits = { ...base, monthlyBudgetMicros: 100_000, monthlyPerCodeMicros: 100_000 };
    // Spends in requests of at most 20,000 µ$, below the 34,750 reserved, so nothing is an overrun.
    const spendTo = (micros: number) => {
      for (let left = micros; left > 0; left -= 20_000) {
        const r = t.begin(a, { ...limits, monthlyBudgetMicros: 10_000_000, monthlyPerCodeMicros: null });
        if (r.ok) t.core.finishScan({ reservationId: r.reservationId, actualMicros: Math.min(left, 20_000), refundScan: false });
      }
    };
    // 35,000 by the 10th at 15:00 is ~112,700 by month end at this pace: over the 100,000 budget.
    spendTo(35_000);
    expect(t.core.usage(NOW, limits).warnings).toEqual(['At this pace the monthly budget runs out before the month ends; AI then pauses until next month.']);
    spendTo(20_000);
    expect(t.core.usage(NOW, limits).warnings[0]).toBe("50% of this month's AI budget is used or reserved.");
    spendTo(30_000);
    const at85 = t.core.usage(NOW, limits).warnings;
    expect(at85).toContain("80% of this month's AI budget is used or reserved.");
    expect(at85).toContain('Code "a" has used 80% or more of its monthly allowance.');
    spendTo(11_000);
    expect(t.core.usage(NOW, limits).warnings).toContain("95% of this month's AI budget is used or reserved.");
  });
});

describe('through the API', () => {
  function setup(env: ConfigEnv = {}, respond?: () => Promise<Anthropic.Message>) {
    const core = new LedgerCore(memorySql());
    const logs: Record<string, unknown>[] = [];
    const config = loadConfig({ ANTHROPIC_API_KEY: 'sk-test', CODE_PEPPER: PEPPER, ADMIN_TOKEN: ADMIN, SCANS_PER_MINUTE_PER_CODE: '60', ...env });
    const ai = fakeClient(respond ?? (async () => fakeMessage(SNEAKERS)));
    const deps: HandlerDeps = { config, ledger: asyncLedger(core), ai, now: () => NOW, log: (e) => logs.push(e) };
    const send = (path: string, init: RequestInit = {}) => handleRequest(new Request(`https://owner-test.example${path}`, init), deps);
    const admin = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
      send(path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${ADMIN}`, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const createCode = async (label = 'Owner') => ((await (await admin('/admin/codes', { label })).json()) as { code: string }).code;
    const scan = (code: string) =>
      send('/v1/scan', { method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ image: fakeJpegBase64() }) });
    const ask = (code: string) =>
      send('/v1/assistant', { method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'interpret', question: 'What did I make last month?' }) });
    return { core, ai, logs, send, admin, createCode, scan, ask, config };
  }

  it('pauses and resumes with the admin token only, and a paused Worker never calls the AI', async () => {
    const t = setup({}, async () => fakeMessage({ intent: 'realized_profit', period: 'last_month' }));
    const code = await t.createCode();
    expect((await t.send('/admin/pause', { method: 'POST', body: '{}' })).status).toBe(401);
    // Admin requests never come from a browser: another site is refused, and even this site's own pages get "not found".
    expect((await t.admin('/admin/pause', {}, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await t.admin('/admin/pause', {}, { Origin: 'https://owner-test.example' })).status).toBe(404);
    const paused = await t.admin('/admin/pause', { reason: 'Cost check' });
    expect(await paused.json()).toEqual({ paused: true, reason: 'Cost check', since: NOW });

    const refused = await t.scan(code);
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({ error: { code: 'paused', message: expect.stringMatching(/switched off/) } });
    const refusedAsk = await t.ask(code);
    expect(refusedAsk.status).toBe(503);
    expect(await refusedAsk.json()).toMatchObject({ error: { code: 'paused', message: expect.stringMatching(/verified calculation is unchanged/) } });
    expect((await t.send('/v1/status', { headers: { Authorization: `Bearer ${code}` } })).status).toBe(503);
    expect(t.ai.calls).toHaveLength(0);

    const usage = (await (await t.admin('/admin/usage')).json()) as { paused: { paused: boolean }; warnings: string[] };
    expect(usage.paused.paused).toBe(true);
    expect(usage.warnings[0]).toMatch(/paused: Cost check/);
    expect(await (await t.admin('/admin/resume', {})).json()).toEqual({ paused: false, reason: null, since: null });
    expect((await t.ask(code)).status).toBe(200);
    expect(t.logs.map((l) => l.evt)).toEqual(expect.arrayContaining(['admin_pause', 'admin_resume']));
  });

  it('lets only as many simultaneous scans reach the AI as one code’s cap covers', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t = setup({ MONTHLY_BUDGET_PER_CODE_USD: '0.10' }, async () => (await gate, fakeMessage(SNEAKERS)));
    const code = await t.createCode();
    let settled = 0;
    const pending = Array.from({ length: 10 }, () => t.scan(code).finally(() => (settled += 1)));
    await vi.waitFor(() => expect(settled).toBe(8));
    expect(t.ai.calls).toHaveLength(2);
    release();
    const responses = await Promise.all(pending);
    expect(responses.filter((r) => r.status === 200)).toHaveLength(2);
    const refused = responses.filter((r) => r.status === 429);
    expect(refused).toHaveLength(8);
    expect(await refused[0].json()).toMatchObject({ error: { code: 'code_monthly_budget', message: expect.stringMatching(/renews on the 1st/) } });
  });

  it('reports scans and AI answers separately in /admin/usage', async () => {
    let answer: unknown = SNEAKERS;
    const t = setup({}, async () => fakeMessage(answer));
    const code = await t.createCode('Owner phone');
    expect((await t.scan(code)).status).toBe(200);
    answer = { intent: 'realized_profit', period: 'last_month' };
    expect((await t.ask(code)).status).toBe(200);
    const usage = (await (await t.admin('/admin/usage')).json()) as { byMode: unknown[]; perCode: unknown[] };
    expect(usage.byMode).toEqual([
      { mode: 'interpret', requests: 1, spentMicros: ACTUAL },
      { mode: 'scan', requests: 1, spentMicros: ACTUAL },
    ]);
    expect(usage.perCode).toEqual([{ codeId: expect.any(String), label: 'Owner phone', spentMicros: 2 * ACTUAL, reservedMicros: 0, capMicros: null }]);
  });
});

describe('answers that never matched the schema (Sonnet and Opus 5.6)', () => {
  it('are discarded and charged at their reported cost, never parsed', () => {
    const message = fakeMessage(SNEAKERS, { stop_reason: 'schema_enforcement_failed' as Anthropic.Message['stop_reason'] });
    const out = interpretMessage(message, 'claude-sonnet-5-6');
    expect(out).toMatchObject({ kind: 'error', error: 'bad_response', detail: 'schema_enforcement_failed', costMicros: ACTUAL, mayBeBilled: false });
  });
  it('are not usable as an AI answer either', async () => {
    const core = new LedgerCore(memorySql());
    const config = loadConfig({ ANTHROPIC_API_KEY: 'sk-test', CODE_PEPPER: PEPPER, ADMIN_TOKEN: ADMIN, SCAN_MODEL: 'claude-sonnet-5-6' });
    const ai = fakeClient(async () => fakeMessage({ intent: 'realized_profit', period: 'last_month' }, { stop_reason: 'schema_enforcement_failed' as Anthropic.Message['stop_reason'] }));
    const deps: HandlerDeps = { config, ledger: asyncLedger(core), ai, now: () => NOW, log: () => undefined };
    const created = await handleRequest(new Request('https://x.example/admin/codes', { method: 'POST', headers: { Authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ label: 'O' }) }), deps);
    const { code } = (await created.json()) as { code: string };
    const res = await handleRequest(
      new Request('https://x.example/v1/assistant', { method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'interpret', question: 'profit?' }) }),
      deps,
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: 'ai_bad_response' } });
    expect(core.usage(NOW, config.limits).spentMicros).toBe(ACTUAL);
  });
});

describe('the AI account can’t pay: credit used up or a spend limit reached', () => {
  // Response bodies as Anthropic documents them (platform.claude.com/docs/en/api/errors and
  // /api/rate-limits, read 2026-12-26). The SDK keeps the whole body on the error.
  const body = (type: string, message: string, details?: Record<string, unknown>) => ({ type: 'error', error: { type, message, ...(details ? { details } : {}) }, request_id: 'req_test' });
  const refusals: [string, () => Error, string][] = [
    ['402 billing_error', () => Anthropic.APIError.generate(402, body('billing_error', 'There’s an issue with your billing.'), undefined, new Headers()), 'billing_error'],
    [
      'organization monthly cap (429 enforced_spend_limit_reached)',
      () =>
        Anthropic.APIError.generate(
          429,
          body('rate_limit_error', 'You have reached your API usage limits: your organization has crossed its monthly API usage threshold. You will regain access on 2027-01-01 at 00:00 UTC.', { error_code: 'enforced_spend_limit_reached' }),
          undefined,
          new Headers(),
        ),
      'organization_spend_cap',
    ],
    [
      'workspace spend limit set by the owner (400)',
      () => Anthropic.APIError.generate(400, body('invalid_request_error', 'You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'), undefined, new Headers()),
      'spend_limit',
    ],
    [
      'organization spend limit set by the owner (400)',
      () => Anthropic.APIError.generate(400, body('invalid_request_error', 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'), undefined, new Headers()),
      'spend_limit',
    ],
    [
      'credit balance too low (400, matched by its wording)',
      () => Anthropic.APIError.generate(400, body('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), undefined, new Headers()),
      'credit_too_low',
    ],
  ];

  function setup(fail: () => Error) {
    const core = new LedgerCore(memorySql());
    const logs: Record<string, unknown>[] = [];
    const config = loadConfig({ ANTHROPIC_API_KEY: 'sk-test', CODE_PEPPER: PEPPER, ADMIN_TOKEN: ADMIN, SCANS_PER_MINUTE_PER_CODE: '60' });
    const ai = fakeClient(() => Promise.reject(fail()));
    const deps: HandlerDeps = { config, ledger: asyncLedger(core), ai, now: () => NOW, log: (e) => logs.push(e) };
    const send = (path: string, init: RequestInit) => handleRequest(new Request(`https://owner-test.example${path}`, init), deps);
    const post = (path: string, auth: string, payload: unknown) => send(path, { method: 'POST', headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    return { core, config, logs, post, ai };
  }

  for (const [name, fail, detail] of refusals) {
    it(`says so plainly, charges nothing and gives the scan back: ${name}`, async () => {
      const t = setup(fail);
      const { code } = (await (await t.post('/admin/codes', ADMIN, { label: 'Owner' })).json()) as { code: string };
      const res = await t.post('/v1/scan', code, { image: fakeJpegBase64() });
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: 'ai_account_limit', message: expect.stringContaining('spending limit or run out of credit') } });
      const usage = t.core.usage(NOW, t.config.limits);
      expect(usage.spentMicros).toBe(0);
      expect(usage.reservedMicros).toBe(0);
      expect(usage.scansToday).toBe(0);
      expect(t.logs).toContainEqual(expect.objectContaining({ evt: 'scan_failed', error: 'account_limit', detail, micros: 0 }));

      const answer = await t.post('/v1/assistant', code, { mode: 'interpret', question: 'What did I make last month?' });
      expect(answer.status).toBe(503);
      expect(await answer.json()).toMatchObject({ error: { code: 'ai_account_limit', message: expect.stringContaining('The verified calculation is unchanged.') } });
      expect(t.core.usage(NOW, t.config.limits).spentMicros).toBe(0);
    });
  }

  it('leaves the other refusals as they were: an ordinary rate limit is "busy", an ordinary bad request an error, a bad key "unavailable"', async () => {
    const cases: [() => Error, string][] = [
      [() => Anthropic.APIError.generate(429, body('rate_limit_error', 'Number of request tokens has exceeded your per-minute rate limit.'), undefined, new Headers()), 'ai_busy'],
      [() => Anthropic.APIError.generate(400, body('invalid_request_error', 'messages: field required'), undefined, new Headers()), 'ai_error'],
      [() => Anthropic.APIError.generate(401, body('authentication_error', 'invalid x-api-key'), undefined, new Headers()), 'scanner_unavailable'],
    ];
    for (const [fail, expected] of cases) {
      const t = setup(fail);
      const { code } = (await (await t.post('/admin/codes', ADMIN, { label: 'Owner' })).json()) as { code: string };
      const res = await t.post('/v1/scan', code, { image: fakeJpegBase64() });
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(expected);
    }
  });
});
