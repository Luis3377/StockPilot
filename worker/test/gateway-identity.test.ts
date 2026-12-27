import { describe, expect, it, vi } from 'vitest';
import { AccessKeys, KEY_REFRESH_MIN_MS, accessToken, emailList, maskEmail, userKeyFor, verifyAccess, type AccessConfig } from '../src/gateway/identity';

const config: AccessConfig = { teamDomain: 'https://team.example.cloudflareaccess.com', audience: 'aud-123' };
const PEPPER = 'test-pepper';
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);
const seconds = Math.floor(NOW / 1000);

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === 'string' ? Buffer.from(bytes) : bytes).toString('base64url');

async function keyPair(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'RS256', use: 'sig' };
  return { kid, privateKey: pair.privateKey, jwk };
}

async function sign(key: { kid: string; privateKey: CryptoKey }, payload: Record<string, unknown>, header: Record<string, unknown> = {}) {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid: key.kid, typ: 'JWT', ...header }));
  const body = b64url(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(head + '.' + body)));
  return head + '.' + body + '.' + b64url(sig);
}

const claims = (over: Record<string, unknown> = {}) => ({
  aud: ['aud-123'], email: 'Tester@Example.com', exp: seconds + 3600, iat: seconds - 10, nbf: seconds - 10,
  iss: config.teamDomain, type: 'app', sub: 'user-1', ...over,
});

function fetcherFor(...jwks: object[][]) {
  let call = 0;
  return vi.fn(async (url: string) => {
    expect(url).toBe(config.teamDomain + '/cdn-cgi/access/certs');
    const keys = jwks[Math.min(call++, jwks.length - 1)];
    return new Response(JSON.stringify({ keys }), { status: 200 });
  });
}

describe('Access identity', () => {
  it('fetches the keys with the global fetch called on its own, as Workers require (no injected fetcher)', async () => {
    // Workers throw "Illegal invocation" when fetch is called as a method of another object.
    const key = await keyPair('k-global');
    const real = globalThis.fetch;
    const seen: string[] = [];
    globalThis.fetch = function (this: unknown, input: RequestInfo | URL) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation: function called with incorrect `this` reference');
      seen.push(String(input));
      return Promise.resolve(new Response(JSON.stringify({ keys: [key.jwk] })));
    } as typeof fetch;
    try {
      const result = await verifyAccess(await sign(key, claims()), config, new AccessKeys(config), PEPPER, NOW);
      expect(result.ok).toBe(true);
      expect(seen).toEqual([config.teamDomain + '/cdn-cgi/access/certs']);
    } finally {
      globalThis.fetch = real;
    }
  });

  it('accepts a valid token and returns a hashed key and masked label, never trusting other headers', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([k.jwk]));
    const result = await verifyAccess(await sign(k, claims()), config, keys, PEPPER, NOW);
    expect(result).toEqual({ ok: true, identity: { email: 'tester@example.com', userKey: await userKeyFor('tester@example.com', PEPPER), label: 't…r@e…' } });
  });

  it('reads the header first, then the Access cookie', () => {
    expect(accessToken(new Headers({ 'Cf-Access-Jwt-Assertion': ' a.b.c ', Cookie: 'CF_Authorization=x.y.z' }))).toBe('a.b.c');
    expect(accessToken(new Headers({ Cookie: 'theme=dark; CF_Authorization=x.y.z; other=1' }))).toBe('x.y.z');
    expect(accessToken(new Headers({ 'Cf-Access-Authenticated-User-Email': 'owner@example.com' }))).toBeNull();
  });

  it('refuses a missing, malformed or unsigned token', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([k.jwk]));
    expect(await verifyAccess(null, config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'missing' });
    expect(await verifyAccess('not-a-token', config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'malformed' });
    const unsigned = b64url(JSON.stringify({ alg: 'none', kid: 'k1' })) + '.' + b64url(JSON.stringify(claims())) + '.';
    expect(await verifyAccess(unsigned, config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'malformed' });
    const hs = await sign(k, claims(), { alg: 'HS256' });
    expect(await verifyAccess(hs, config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'malformed' });
  });

  it('refuses a token signed by another key, or with an edited payload', async () => {
    const real = await keyPair('k1');
    const forger = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([real.jwk]));
    expect(await verifyAccess(await sign(forger, claims()), config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'bad_signature' });
    const [h, , s] = (await sign(real, claims())).split('.');
    const edited = h + '.' + b64url(JSON.stringify(claims({ email: 'owner@example.com' }))) + '.' + s;
    expect(await verifyAccess(edited, config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'bad_signature' });
  });

  it('checks expiry, not-before and issued-at with a minute of clock skew', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([k.jwk]));
    const check = async (over: Record<string, unknown>) => (await verifyAccess(await sign(k, claims(over)), config, keys, PEPPER, NOW)).ok;
    expect(await check({ exp: seconds - 30 })).toBe(true);
    expect(await check({ exp: seconds - 61 })).toBe(false);
    expect(await check({ exp: undefined })).toBe(false);
    expect(await check({ nbf: seconds + 120 })).toBe(false);
    expect(await check({ iat: seconds + 120 })).toBe(false);
  });

  it('checks the issuer and the audience', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([k.jwk]));
    expect(await verifyAccess(await sign(k, claims({ iss: 'https://other.cloudflareaccess.com' })), config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'wrong_issuer' });
    expect(await verifyAccess(await sign(k, claims({ aud: ['another-app'] })), config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'wrong_audience' });
    expect((await verifyAccess(await sign(k, claims({ aud: 'aud-123' })), config, keys, PEPPER, NOW)).ok).toBe(true);
  });

  it('refuses service tokens, which have no email', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, fetcherFor([k.jwk]));
    expect(await verifyAccess(await sign(k, claims({ email: undefined, common_name: 'svc.access' })), config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'no_email' });
  });

  it('fails closed when the keys cannot be fetched', async () => {
    const k = await keyPair('k1');
    const keys = new AccessKeys(config, async () => new Response('down', { status: 503 }));
    expect(await verifyAccess(await sign(k, claims()), config, keys, PEPPER, NOW)).toEqual({ ok: false, error: 'keys_unavailable' });
  });

  it('caches keys, refreshes once for a new key ID, and rate-limits refreshes', async () => {
    const old = await keyPair('old');
    const rotated = await keyPair('new');
    const fetcher = fetcherFor([old.jwk], [old.jwk, rotated.jwk]);
    const keys = new AccessKeys(config, fetcher);
    expect((await verifyAccess(await sign(old, claims()), config, keys, PEPPER, NOW)).ok).toBe(true);
    expect((await verifyAccess(await sign(old, claims()), config, keys, PEPPER, NOW + 1000)).ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    // Cloudflare rotated its keys: one refresh picks up the new one.
    expect((await verifyAccess(await sign(rotated, claims()), config, keys, PEPPER, NOW + 2000)).ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    // Unknown key IDs right after can't trigger more fetches.
    const stranger = await keyPair('unknown');
    expect(await verifyAccess(await sign(stranger, claims()), config, keys, PEPPER, NOW + 3000)).toEqual({ ok: false, error: 'bad_signature' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await verifyAccess(await sign(stranger, claims()), config, keys, PEPPER, NOW + 3000 + KEY_REFRESH_MIN_MS + 1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('masks emails and parses the owner and AI lists', async () => {
    expect(maskEmail('tester@example.com')).toBe('t…r@e…');
    expect(maskEmail('al@x.io')).toBe('a…@x…');
    expect(emailList(' A@x.com, b@Y.com ,,')).toEqual(new Set(['a@x.com', 'b@y.com']));
    expect(emailList(undefined).size).toBe(0);
    expect(await userKeyFor('a@x.com', 'p1')).not.toBe(await userKeyFor('a@x.com', 'p2'));
    expect(await userKeyFor('a@x.com', 'p1')).toMatch(/^[0-9a-f]{64}$/);
  });
});
