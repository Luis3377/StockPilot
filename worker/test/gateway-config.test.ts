import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadGatewayConfig } from '../src/gateway/config';
import { ENV } from './gatewayHelpers';

/** The [vars] of a wrangler file (simple key = "value" lines only). */
function wranglerVars(file: string): Record<string, string> {
  const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const section = text.split('[vars]')[1].split(/\n\[/)[0];
  return Object.fromEntries([...section.matchAll(/^([A-Z_]+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]));
}

describe('gateway settings', () => {
  it('a full, valid configuration is ready', () => {
    const c = loadGatewayConfig(ENV);
    expect(c.problems).toEqual([]);
    expect(c.ready).toBe(true);
    expect(c.limits).toEqual({ personDayMicros: 500_000, personMonthMicros: 3_000_000, personTurnsPerMinute: 6, personRequestsPerMinute: 40, totalDayMicros: 2_000_000, totalMonthMicros: 10_000_000, voiceDaySeconds: 0, voiceMonthSeconds: 0, documentsPerDay: 30 });
    // Attachments stay off until switched on by their own setting.
    expect(c.attachments).toMatchObject({ ready: false, problems: ['AI_ATTACHMENTS_ENABLED is not "true"'], maxPages: 10, maxPhotos: 4, documentsPerDay: 30 });
    expect(c.owners.has('owner@example.com') && c.users.has('owner@example.com')).toBe(true);
    expect(c.allowRealRecords).toBe(false);
  });

  it('the committed gateway config ships with AI off, demo records only, and no secrets', () => {
    const vars = wranglerVars('wrangler.gateway.toml');
    expect(vars.AI_ENABLED).toBe('false');
    expect(vars.ALLOW_REAL_RECORDS).toBe('false');
    for (const secret of ['OPENAI_API_KEY', 'USER_KEY_PEPPER', 'STATE_SIGNING_KEY', 'ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'AI_USERS', 'AI_OWNERS']) expect(vars).not.toHaveProperty(secret);
    const c = loadGatewayConfig(vars);
    expect(c.ready).toBe(false);
    expect(c.problems).toContain('AI_ENABLED is not "true"');
    expect(vars).not.toHaveProperty('AI_ATTACHMENTS_ENABLED', 'true');
    expect(c.attachments.ready).toBe(false);
    expect(c.problems).toContain('OPENAI_API_KEY is not set');
    // Everything it does set is valid: the only problems are the switch and what the owner adds.
    expect(c.problems.filter((p) => !/AI_ENABLED|OPENAI_API_KEY|ACCESS_|PEPPER|SIGNING_KEY|AI_USERS/.test(p))).toEqual([]);
  });

  it('the gateway Worker gets the incoming request signal, so Stop ends the OpenAI call (GW-02)', () => {
    const text = readFileSync(new URL('../wrangler.gateway.toml', import.meta.url), 'utf8');
    const date = /^compatibility_date = "(\d{4}-\d{2}-\d{2})"/m.exec(text)![1];
    const flags = /^compatibility_flags = \[([^\]]*)\]/m.exec(text)?.[1] ?? '';
    expect(flags).not.toContain('disable_request_signal');
    expect(date >= '2026-11-17' || flags.includes('"enable_request_signal"')).toBe(true);
  });

  it('the scanner and owner-test configs are not touched by the gateway', () => {
    for (const file of ['wrangler.toml', 'wrangler.owner-test.toml']) {
      const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
      expect(text).not.toMatch(/gateway|GATEWAY_LEDGER|AI_ENABLED/);
    }
  });

  it('nothing is on unless AI_ENABLED is exactly "true"', () => {
    for (const value of [undefined, '', 'TRUE', '1', 'yes', ' false']) expect(loadGatewayConfig({ ...ENV, AI_ENABLED: value }).ready).toBe(false);
  });

  it('refuses a model without a price, and names that it did', () => {
    const c = loadGatewayConfig({ ...ENV, AI_MODEL: 'gpt-6.2-sol' });
    expect(c.ready).toBe(false);
    expect(c.price).toBeNull();
    expect(c.problems).toContain('AI_MODEL has no price in cost.ts');
    expect(loadGatewayConfig({ ...ENV, AI_MODEL: 'toString' }).price).toBeNull();
  });

  it('caps the total at $100 a month and keeps day ≤ month ≤ total', () => {
    expect(loadGatewayConfig({ ...ENV, AI_TOTAL_MONTH_USD: '100.01' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, AI_TOTAL_MONTH_USD: '100', AI_TOTAL_DAY_USD: '2' }).ready).toBe(true);
    expect(loadGatewayConfig({ ...ENV, AI_TOTAL_DAY_USD: '11' }).problems).toContain('AI_TOTAL_DAY_USD is above AI_TOTAL_MONTH_USD');
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_MONTH_USD: '11' }).problems).toContain('AI_PERSON_MONTH_USD is above AI_TOTAL_MONTH_USD');
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_DAY_USD: '4' }).problems).toContain('AI_PERSON_DAY_USD is above AI_PERSON_MONTH_USD');
    for (const bad of ['', '-1', '1e2', '5.001', 'Infinity', 'NaN', '$5']) expect(loadGatewayConfig({ ...ENV, AI_PERSON_DAY_USD: bad }).ready).toBe(false);
  });

  it('needs Access settings, two different long secrets, and at least one person', () => {
    expect(loadGatewayConfig({ ...ENV, ACCESS_TEAM_DOMAIN: 'http://team.example.cloudflareaccess.com' }).access).toBeNull();
    expect(loadGatewayConfig({ ...ENV, ACCESS_TEAM_DOMAIN: 'https://evil.example.com' }).access).toBeNull();
    expect(loadGatewayConfig({ ...ENV, ACCESS_AUD: '' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, USER_KEY_PEPPER: 'short' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, STATE_SIGNING_KEY: ENV.USER_KEY_PEPPER }).problems).toContain('USER_KEY_PEPPER and STATE_SIGNING_KEY must differ');
    expect(loadGatewayConfig({ ...ENV, AI_USERS: '', AI_OWNERS: '' }).problems).toContain('AI_USERS and AI_OWNERS are empty');
  });

  it('bounds the output cap, the effort and the rate', () => {
    expect(loadGatewayConfig({ ...ENV, AI_MAX_OUTPUT_TOKENS: '100000' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, AI_MAX_OUTPUT_TOKENS: '800' }).maxOutputTokens).toBe(800);
    expect(loadGatewayConfig({ ...ENV, AI_REASONING_EFFORT: 'xhigh' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_TURNS_PER_MINUTE: '0' }).ready).toBe(false);
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_TURNS_PER_MINUTE: '61' }).ready).toBe(false);
    // The raw ceiling must let one question with all 6 tool rounds finish (7 requests).
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_REQUESTS_PER_MINUTE: '6' }).problems).toContain('AI_PERSON_REQUESTS_PER_MINUTE must be 7 to 240');
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_REQUESTS_PER_MINUTE: '7', AI_PERSON_TURNS_PER_MINUTE: '1' }).ready).toBe(true);
    expect(loadGatewayConfig({ ...ENV, AI_PERSON_REQUESTS_PER_MINUTE: '8', AI_PERSON_TURNS_PER_MINUTE: '9' }).problems).toContain('AI_PERSON_REQUESTS_PER_MINUTE is below AI_PERSON_TURNS_PER_MINUTE');
  });

  it('turns on real records only for exactly "true"', () => {
    expect(loadGatewayConfig({ ...ENV, ALLOW_REAL_RECORDS: 'yes' }).allowRealRecords).toBe(false);
    expect(loadGatewayConfig({ ...ENV, ALLOW_REAL_RECORDS: 'true' }).allowRealRecords).toBe(true);
  });
});
