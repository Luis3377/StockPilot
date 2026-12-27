// The owner-only AI test Worker (src/askOwner.ts, wrangler.ask-owner.toml): pages only for the
// signed-in owner, with strict headers, and settings that are off until a stage turns them on.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadGatewayConfig, type GatewayEnv } from '../src/gateway/config';
import { AccessKeys } from '../src/gateway/identity';
import { PAGE_CSP, PAGE_HEADERS, servePage, THEME_SCRIPT_HASH } from '../src/askOwnerPages';
import { accessJwt, AUD, ENV, NOW, teamKeysFetch } from './gatewayHelpers';

const OWNER_ENV: GatewayEnv = { ...ENV, AI_USERS: '', AI_OWNERS: 'owner@example.com', APP_ORIGIN: '' };
const PAGE = 'https://stockpilot-ask-owner.example.workers.dev/index.html';

function setup(env: GatewayEnv = OWNER_ENV, fetcher = teamKeysFetch) {
  const config = loadGatewayConfig(env);
  const served: Request[] = [];
  const assets = {
    async fetch(request: Request) {
      served.push(request);
      return new Response('<!doctype html><title>StockPilot</title>', { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"x"' } });
    },
  };
  const keys = config.access ? new AccessKeys(config.access, fetcher) : null;
  const page = (init: RequestInit = {}, url = PAGE) => servePage(new Request(url, init), { config, keys, assets, now: NOW });
  return { page, served };
}
const signedIn = async (email = 'owner@example.com', over = {}) => ({ headers: { 'Cf-Access-Jwt-Assertion': await accessJwt(email, over) } });

describe('owner test pages', () => {
  it('refuses every page until the Access settings and the owner are set', async () => {
    for (const missing of ['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'USER_KEY_PEPPER', 'AI_OWNERS'] as const) {
      const { page, served } = setup({ ...OWNER_ENV, [missing]: '' });
      const res = await page(await signedIn());
      expect(res.status, missing).toBe(503);
      expect(await res.text()).toContain('not set up');
      expect(served).toHaveLength(0);
    }
  });

  it('serves the owner, signed in by header or by the Access cookie, with the security headers', async () => {
    const { page, served } = setup();
    const res = await page(await signedIn());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>StockPilot</title>');
    expect(res.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    for (const [name, value] of Object.entries(PAGE_HEADERS)) expect(res.headers.get(name), name).toBe(value);
    const cookie = await page({ headers: { Cookie: 'other=1; CF_Authorization=' + (await accessJwt('Owner@Example.com')) } });
    expect(cookie.status).toBe(200);
    const head = await page({ method: 'HEAD', ...(await signedIn()) });
    expect(head.status).toBe(200);
    expect(served).toHaveLength(3);
  });

  it('refuses anyone else, an unsigned request and a token for another application', async () => {
    const { page, served } = setup();
    const cases: [string, RequestInit][] = [
      ['no token', {}],
      ['someone else', await signedIn('tester@example.com')],
      ['another application', await signedIn('owner@example.com', { aud: ['another-' + AUD] })],
      ['expired', await signedIn('owner@example.com', { exp: Math.floor(NOW / 1000) - 3600 })],
      ['forged', { headers: { 'Cf-Access-Jwt-Assertion': (await accessJwt('owner@example.com')).slice(0, -6) + 'AAAAAA' } }],
    ];
    for (const [name, init] of cases) {
      const res = await page(init);
      expect(res.status, name).toBe(403);
      expect(res.headers.get('Cache-Control'), name).toBe('no-store');
    }
    expect(served).toHaveLength(0);
  });

  it('answers 503 when the sign-in keys cannot be fetched, and 405 to anything but GET and HEAD', async () => {
    const down = setup(OWNER_ENV, async () => new Response('down', { status: 502 }));
    expect((await down.page(await signedIn())).status).toBe(503);
    const { page, served } = setup();
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await page({ method, ...(await signedIn()) })).status, method).toBe(405);
    expect(served).toHaveLength(0);
  });

  it('allows the theme script in index.html and no other inline script', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    expect(inline).toEqual([THEME_SCRIPT_HASH]);
    expect(PAGE_CSP).toContain(`script-src 'self' ${THEME_SCRIPT_HASH}`);
    expect(PAGE_CSP).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
  });
});

/** The [vars] of wrangler.ask-owner.toml (simple key = "value" lines). */
function tomlVars(): Record<string, string> {
  const toml = readFileSync(new URL('../wrangler.ask-owner.toml', import.meta.url), 'utf8');
  const section = toml.split(/^\[vars\]$/m)[1].split(/^\[/m)[0];
  return Object.fromEntries([...section.matchAll(/^([A-Z_]+) = "([^"]*)"$/gm)].map((m) => [m[1], m[2]]));
}
/** What the owner adds in the Worker's settings, and what the workflow generates. */
const SECRETS: GatewayEnv = {
  OPENAI_API_KEY: 'sk-test-not-a-real-key',
  ACCESS_TEAM_DOMAIN: 'https://example-team.cloudflareaccess.com',
  ACCESS_AUD: AUD,
  AI_OWNERS: 'owner@example.com',
  USER_KEY_PEPPER: 'p'.repeat(64),
  STATE_SIGNING_KEY: 's'.repeat(64),
};

describe('wrangler.ask-owner.toml', () => {
  const toml = readFileSync(new URL('../wrangler.ask-owner.toml', import.meta.url), 'utf8');

  it('is a separate Worker: its own name and ledger, one address, every request through the sign-in check', () => {
    expect(toml).toMatch(/^name = "stockpilot-ask-owner"$/m);
    expect(toml).toMatch(/^main = "src\/askOwner\.ts"$/m);
    expect(toml).toMatch(/^workers_dev = true$/m);
    expect(toml).toMatch(/^preview_urls = false$/m);
    expect(toml).toMatch(/^run_worker_first = true$/m);
    expect(toml).toMatch(/^directory = "\.\.\/dist-ask-owner"$/m);
    expect(toml).toMatch(/^compatibility_flags = \["enable_request_signal"\]$/m);
    const settings = toml.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n');
    expect(settings).not.toMatch(/^\s*routes?\s*=|^\s*\[\[?routes|stockpilot-scanner|stockpilot-owner-voice|stockpilot-beta|stockpilot-ai-gateway/m);
  });

  it('holds no secret and starts with AI off, voice at 0 minutes and real records refused', () => {
    const vars = tomlVars();
    for (const name of Object.keys(SECRETS)) expect(vars[name], name).toBeUndefined();
    expect(vars).toMatchObject({ AI_ENABLED: 'false', ALLOW_REAL_RECORDS: 'false', AI_VOICE_DAY_MINUTES: '0', AI_VOICE_MONTH_MINUTES: '0' });
    const config = loadGatewayConfig({ ...vars, ...SECRETS });
    expect(config.ready).toBe(false);
    expect(config.problems).toEqual(['AI_ENABLED is not "true"']);
  });

  it('stage chat turns on chat only; stage voice adds 5 minutes a day and 15 a month; caps as proposed', () => {
    const chat = loadGatewayConfig({ ...tomlVars(), ...SECRETS, AI_ENABLED: 'true' });
    expect(chat.problems).toEqual([]);
    expect(chat.ready).toBe(true);
    expect(chat.voice.ready).toBe(false);
    expect(chat.limits).toMatchObject({ totalMonthMicros: 5_000_000, totalDayMicros: 1_000_000, personMonthMicros: 3_000_000, personDayMicros: 500_000 });
    const voice = loadGatewayConfig({ ...tomlVars(), ...SECRETS, AI_ENABLED: 'true', AI_VOICE_DAY_MINUTES: '5', AI_VOICE_MONTH_MINUTES: '15' });
    expect(voice.problems).toEqual([]);
    expect(voice.voice).toMatchObject({ ready: true, model: 'gpt-live-1.2', microsPerSecond: 1000, maxCallSeconds: 300 });
    expect(voice.limits).toMatchObject({ voiceDaySeconds: 300, voiceMonthSeconds: 900 });
    // The only person is the owner (owners are added to the people allowed to use AI).
    expect([...voice.users]).toEqual(['owner@example.com']);
  });
});
