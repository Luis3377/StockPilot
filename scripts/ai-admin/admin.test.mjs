import { describe, expect, it } from 'vitest';
import { handleGateway } from '../../worker/src/gateway/handler.ts';
import { APP, ENV, accessJwt, harness } from '../../worker/test/gatewayHelpers.ts';
import { AdminError, cloudflaredAccess, duration, formatReport, gatewayOrigin, parseArgs, run, usd } from './admin.mjs';

// A made-up token in a JWT's shape (never a real sign-in).
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6Im93bmVyIn0.c2lnbmF0dXJl';
const URL_ARG = ['--url', APP];

function access({ tokens = [TOKEN], login = true } = {}) {
  const calls = { token: 0, login: 0 };
  return {
    calls,
    async token() {
      calls.token++;
      return tokens.length > 1 ? tokens.shift() : tokens[0];
    },
    async login() {
      calls.login++;
      return login;
    },
  };
}

function capture() {
  const lines = [];
  return { lines, out: (l) => lines.push(String(l)), err: (l) => lines.push(String(l)), text: () => lines.join('\n') };
}

const REPORT = {
  ready: true, problems: [], model: 'gpt-6-luna', month: '2026-12',
  paused: { paused: false, reason: null, since: null }, voiceOff: null, calls: 0,
  total: { spentMicros: 12_345, reservedMicros: 1_619, limitMicros: 10_000_000 },
  today: { spentMicros: 0, reservedMicros: 0, limitMicros: 2_000_000 },
  people: [{ label: 't…r@e…', spentMicros: 12_345, reservedMicros: 0, requests: 7, voiceSeconds: 95 }],
  overruns: { count: 0, excessMicros: 0 },
};

describe('arguments', () => {
  it('takes the address from --url or STOCKPILOT_AI_URL, https only, origin only', () => {
    expect(parseArgs(['usage', '--url', 'https://app.example/ask#x'])).toMatchObject({ command: 'usage', origin: 'https://app.example' });
    expect(parseArgs(['usage'], { STOCKPILOT_AI_URL: 'https://app.example' })).toMatchObject({ origin: 'https://app.example' });
    expect(parseArgs(['usage', '--url=https://app.example'])).toMatchObject({ origin: 'https://app.example' });
    expect(parseArgs(['usage', '--url', 'http://app.example']).error).toMatch(/https/);
    expect(parseArgs(['usage']).error).toMatch(/--url/);
    expect(gatewayOrigin('https://user:pw@app.example')).toBeNull();
  });

  it('knows three commands; only pause takes words', () => {
    expect(parseArgs(['pause', 'too', 'many', 'calls', ...URL_ARG])).toMatchObject({ command: 'pause', reason: 'too many calls' });
    expect(parseArgs(['resume', 'now', ...URL_ARG]).error).toMatch(/no other words/);
    expect(parseArgs(['delete', ...URL_ARG]).error).toMatch(/Unknown command/);
    expect(parseArgs(['usage', '--force', ...URL_ARG]).error).toMatch(/Unknown option/);
    expect(parseArgs(['pause', 'x'.repeat(201), ...URL_ARG]).error).toMatch(/200/);
    expect(parseArgs(['resume', '--yes', '--json', ...URL_ARG])).toMatchObject({ yes: true, json: true });
  });
});

describe('the report', () => {
  it('shows small amounts to four places and time in minutes', () => {
    expect(usd(1_619)).toBe('$0.0016');
    expect(usd(0)).toBe('$0.0000');
    expect(usd(10_000_000)).toBe('$10.00');
    expect(duration(95)).toBe('1 min 35 s');
    expect(duration(42)).toBe('42 s');
  });

  it('says what is on, what is spent and who spent it', () => {
    const text = formatReport(REPORT);
    expect(text).toContain('AI: on');
    expect(text).toContain('This month: $0.0123 spent, $0.0016 held, limit $10.00');
    expect(text).toContain('t…r@e…  $0.0123  7 requests  1 min 35 s voice');
    const paused = formatReport({ ...REPORT, ready: false, problems: ['AI_ENABLED is not "true"'], paused: { paused: true, reason: 'test', since: Date.UTC(2026, 11, 27, 21, 5) }, voiceOff: 'close_unconfirmed', calls: 1 });
    expect(paused).toContain('Setup: NOT READY (AI_ENABLED is not "true")');
    expect(paused).toContain('AI: PAUSED since 2026-12-27 21:05 UTC (test)');
    expect(paused).toContain('Voice: OFF');
  });
});

describe('requests', () => {
  it('usage: a GET with the sign-in token, no Origin, and never prints the token', async () => {
    const seen = [];
    const c = capture();
    const code = await run(['usage', ...URL_ARG], { env: {}, access: access(), ...c, fetch: async (url, init) => (seen.push({ url, init }), Response.json(REPORT)) });
    expect(code).toBe(0);
    expect(seen[0].url).toBe('https://app.example/api/ai/admin/usage');
    expect(seen[0].init).toMatchObject({ method: 'GET', redirect: 'manual', headers: { 'cf-access-token': TOKEN } });
    expect(seen[0].init.headers.Origin).toBeUndefined();
    expect(c.text()).toContain('StockPilot AI · 2026-12');
    expect(c.text()).not.toContain(TOKEN);
  });

  it('pause: a POST with the app’s Origin and the reason', async () => {
    const seen = [];
    const c = capture();
    await run(['pause', 'over', 'budget', ...URL_ARG], { env: {}, access: access(), ...c, fetch: async (url, init) => (seen.push(init), Response.json({ paused: true, reason: 'over budget', callsClosed: 2 })) });
    expect(seen[0]).toMatchObject({ method: 'POST', headers: { Origin: 'https://app.example' }, body: '{"reason":"over budget"}' });
    expect(c.text()).toBe('AI paused for everyone (over budget). Voice calls ended: 2.');
  });

  it('resume asks first, and does nothing without a yes', async () => {
    let fetched = 0;
    const fetch = async () => (fetched++, Response.json({ paused: false, voiceOff: null }));
    expect(await run(['resume', ...URL_ARG], { env: {}, access: access(), ...capture(), ask: async () => 'no', fetch })).toBe(1);
    expect(fetched).toBe(0);
    expect(await run(['resume', ...URL_ARG], { env: {}, access: access(), ...capture(), ask: async () => ' YES ', fetch })).toBe(0);
    expect(await run(['resume', '--yes', ...URL_ARG], { env: {}, access: access(), ...capture(), ask: async () => { throw new Error('asked'); }, fetch })).toBe(0);
    expect(fetched).toBe(2);
  });

  it('signs in when there is no token, and says how when sign-in fails', async () => {
    const a = access({ tokens: [null, TOKEN] });
    expect(await run(['usage', ...URL_ARG], { env: {}, access: a, ...capture(), fetch: async () => Response.json(REPORT) })).toBe(0);
    expect(a.calls.login).toBe(1);
    const c = capture();
    expect(await run(['usage', ...URL_ARG], { env: {}, access: access({ tokens: [null], login: false }), ...c, fetch: async () => Response.json(REPORT) })).toBe(1);
    expect(c.text()).toContain('cloudflared access login https://app.example');
  });

  it('an expired sign-in (Access redirects) signs in again once', async () => {
    const a = access();
    let n = 0;
    const fetch = async () => (++n === 1 ? new Response(null, { status: 302 }) : Response.json(REPORT));
    expect(await run(['usage', ...URL_ARG], { env: {}, access: a, ...capture(), fetch })).toBe(0);
    expect(a.calls.login).toBe(1);
    const c = capture();
    expect(await run(['usage', ...URL_ARG], { env: {}, access: access(), ...c, fetch: async () => new Response(null, { status: 302 }) })).toBe(1);
    expect(c.text()).toMatch(/didn’t accept the sign-in/);
  });

  it('explains a 404, a 403 and a network failure in plain words', async () => {
    const answer = async (response) => {
      const c = capture();
      await run(['usage', ...URL_ARG], { env: {}, access: access(), ...c, fetch: async () => response() });
      return c.text();
    };
    expect(await answer(() => new Response('{}', { status: 404 }))).toMatch(/owner list \(AI_OWNERS\)/);
    expect(await answer(() => new Response('', { status: 403 }))).toMatch(/refused this email/);
    expect(await answer(() => { throw new TypeError('fetch failed'); })).toMatch(/Couldn’t reach/);
    expect(await answer(() => Response.json({ error: { code: 'not_configured', message: 'AI is not set up.' } }, { status: 503 }))).toBe('The gateway answered 503. AI is not set up. (not_configured)');
  });
});

describe('cloudflared', () => {
  it('asks cloudflared for this address’s token and accepts only a token', async () => {
    const asked = [];
    const exec = (stdout, error = null) => (cmd, args, opts, cb) => (asked.push([cmd, ...args]), cb(error, stdout));
    expect(await cloudflaredAccess({ exec: exec(TOKEN + '\n') }).token('https://app.example')).toBe(TOKEN);
    expect(asked[0]).toEqual(['cloudflared', 'access', 'token', '-app=https://app.example']);
    expect(await cloudflaredAccess({ exec: exec('Unable to find token for provided application.') }).token('https://app.example')).toBeNull();
    expect(await cloudflaredAccess({ exec: exec('', Object.assign(new Error('x'), { code: 1 })) }).token('https://app.example')).toBeNull();
    await expect(cloudflaredAccess({ exec: exec('', Object.assign(new Error('x'), { code: 'ENOENT' })) }).token('https://app.example')).rejects.toBeInstanceOf(AdminError);
  });
});

describe('against the real gateway (Access played by the test)', () => {
  // What Cloudflare Access does: checks the token, then passes the request on with its own assertion.
  const viaAccess = (h, email) => async (url, init) => {
    const headers = new Headers(init.headers);
    expect(headers.get('cf-access-token')).toBe(TOKEN);
    headers.delete('cf-access-token');
    headers.set('Cf-Access-Jwt-Assertion', await accessJwt(email));
    return handleGateway(new Request(url, { method: init.method, headers, body: init.body }), h.deps);
  };

  it('the owner sees usage, pauses (testers are refused) and resumes', async () => {
    const h = harness(ENV);
    const owner = { env: {}, access: access(), fetch: viaAccess(h, 'owner@example.com') };
    const c = capture();
    expect(await run(['usage', ...URL_ARG], { ...owner, ...c })).toBe(0);
    expect(c.text()).toContain('Setup: ready');
    expect(c.text()).toContain('AI: on');

    const p = capture();
    expect(await run(['pause', 'checking', 'costs', ...URL_ARG], { ...owner, ...p })).toBe(0);
    expect(p.text()).toBe('AI paused for everyone (checking costs). Voice calls ended: 0.');
    expect(await (await h.request('GET', 'status')).json()).toMatchObject({ enabled: false, reason: 'paused' });

    expect(await run(['resume', '--yes', ...URL_ARG], { ...owner, ...capture() })).toBe(0);
    expect(await (await h.request('GET', 'status')).json()).toMatchObject({ enabled: true, reason: null });
  });

  it('anyone else gets the owner-list message, and nothing changes', async () => {
    const h = harness(ENV);
    const c = capture();
    expect(await run(['pause', ...URL_ARG], { env: {}, access: access(), fetch: viaAccess(h, 'tester@example.com'), ...c })).toBe(1);
    expect(c.text()).toMatch(/AI_OWNERS/);
    expect(await (await h.request('GET', 'status')).json()).toMatchObject({ enabled: true });
  });
});
