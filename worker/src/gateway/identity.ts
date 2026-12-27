// Who is asking: taken only from the Cloudflare Access token, verified here (contract §1.3).
//
// Cloudflare Access puts a signed token on every request it lets through, in the
// Cf-Access-Jwt-Assertion header (and the CF_Authorization cookie). The signature is checked
// against the team's published keys, with the issuer, audience and expiry. Anything the
// browser says about itself is ignored. Any doubt fails closed: no identity, no AI.

export interface AccessConfig {
  /** The Access team address, e.g. https://example.cloudflareaccess.com (no trailing slash). */
  teamDomain: string;
  /** The Access application's audience tag. */
  audience: string;
}

export interface Identity {
  /** Lower-cased email from the verified token. Never logged or stored as is. */
  email: string;
  /** HMAC of the email: the only key the ledger stores. */
  userKey: string;
  /** Masked for reports and the status call, e.g. "t…r@e…". */
  label: string;
}

export type IdentityError = 'missing' | 'malformed' | 'bad_signature' | 'expired' | 'wrong_audience' | 'wrong_issuer' | 'no_email' | 'keys_unavailable';

export type IdentityResult = { ok: true; identity: Identity } | { ok: false; error: IdentityError };

interface Jwk extends JsonWebKey {
  kid?: string;
}

/** Fetches the team's public keys. Injected so tests never touch the network. */
export type KeyFetcher = (url: string) => Promise<Response>;

/** Allowed clock difference between Cloudflare and this Worker. */
export const CLOCK_SKEW_SECONDS = 60;
/** Keys are cached this long; an unknown key ID triggers one early refresh. */
export const KEY_CACHE_MS = 60 * 60 * 1000;
/** At most one early refresh this often, so forged key IDs can't make the Worker hammer Cloudflare. */
export const KEY_REFRESH_MIN_MS = 60 * 1000;

/** Caches the team's keys per Worker instance. */
export class AccessKeys {
  private keys = new Map<string, CryptoKey>();
  private fetchedAt = -Infinity;
  private refreshedAt = -Infinity;

  // The default is a closure: Workers refuse `fetch` called as a method of another object
  // ("Illegal invocation"), which is what `this.fetcher(...)` would do with `fetch` itself.
  constructor(private config: AccessConfig, private fetcher: KeyFetcher = (url) => fetch(url)) {}

  async key(kid: string, now: number): Promise<CryptoKey | null> {
    if (now - this.fetchedAt > KEY_CACHE_MS) await this.load(now);
    let key = this.keys.get(kid);
    if (!key && now - this.refreshedAt > KEY_REFRESH_MIN_MS) {
      this.refreshedAt = now;
      await this.load(now);
      key = this.keys.get(kid);
    }
    return key ?? null;
  }

  private async load(now: number): Promise<void> {
    const response = await this.fetcher(this.config.teamDomain + '/cdn-cgi/access/certs');
    if (!response.ok) throw new Error('Access keys unavailable: ' + response.status);
    const body = (await response.json()) as { keys?: Jwk[] };
    const next = new Map<string, CryptoKey>();
    for (const jwk of body.keys ?? []) {
      if (jwk.kty !== 'RSA' || !jwk.kid || !jwk.n || !jwk.e) continue;
      const { kid, ...material } = jwk;
      next.set(kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: material.n, e: material.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
    if (next.size === 0) throw new Error('Access keys unavailable: no RSA keys');
    this.keys = next;
    this.fetchedAt = now;
  }
}

/** The token from the header Access sets, or its cookie. */
export function accessToken(headers: Headers): string | null {
  const header = headers.get('Cf-Access-Jwt-Assertion');
  if (header) return header.trim();
  const cookie = headers.get('Cookie') ?? '';
  const match = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookie);
  return match ? match[1] : null;
}

function base64UrlBytes(part: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(part)) return null;
  const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
  try {
    const raw = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function jsonPart(part: string): Record<string, unknown> | null {
  const bytes = base64UrlBytes(part);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** "tester@example.com" -> "t…r@e…": enough for the owner to tell people apart, not enough to read the address. */
export function maskEmail(email: string): string {
  const [local, domain = ''] = email.split('@');
  const ends = (s: string) => (s.length <= 1 ? s + '…' : s[0] + '…' + (s.length > 2 ? s[s.length - 1] : ''));
  return ends(local) + '@' + (domain ? domain[0] + '…' : '');
}

/** HMAC-SHA256 of the email with a server secret, hex. Same person, same key; no way back to the email. */
export async function userKeyFor(email: string, pepper: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(email)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Verifies an Access token and returns who it belongs to. */
export async function verifyAccess(token: string | null, config: AccessConfig, keys: AccessKeys, pepper: string, now = Date.now()): Promise<IdentityResult> {
  if (!token) return { ok: false, error: 'missing' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, error: 'malformed' };
  const header = jsonPart(parts[0]);
  const payload = jsonPart(parts[1]);
  const signature = base64UrlBytes(parts[2]);
  if (!header || !payload || !signature) return { ok: false, error: 'malformed' };
  // Only RS256 with a key ID: never "none", never a shared-secret algorithm.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return { ok: false, error: 'malformed' };

  let key: CryptoKey | null;
  try {
    key = await keys.key(header.kid, now);
  } catch {
    return { ok: false, error: 'keys_unavailable' };
  }
  if (!key) return { ok: false, error: 'bad_signature' };
  const signed = new TextEncoder().encode(parts[0] + '.' + parts[1]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
  if (!valid) return { ok: false, error: 'bad_signature' };

  const seconds = Math.floor(now / 1000);
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < seconds) return { ok: false, error: 'expired' };
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SECONDS > seconds) return { ok: false, error: 'expired' };
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > seconds) return { ok: false, error: 'expired' };
  if (payload.iss !== config.teamDomain) return { ok: false, error: 'wrong_issuer' };
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.audience)) return { ok: false, error: 'wrong_audience' };
  // Service tokens carry no email: they are machines, not people with an allowance.
  if (typeof payload.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(payload.email)) return { ok: false, error: 'no_email' };

  const email = payload.email.toLowerCase();
  return { ok: true, identity: { email, userKey: await userKeyFor(email, pepper), label: maskEmail(email) } };
}

/** "a@x.com, B@y.com" -> a set of lower-cased emails (the owner and AI lists are Worker secrets). */
export function emailList(value: string | undefined): Set<string> {
  return new Set((value ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}
