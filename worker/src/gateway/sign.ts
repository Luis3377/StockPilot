// Signatures on the items the server hands the browser (contract §5.1). The browser keeps the
// transcript, so the server signs each model item for the verified person and refuses any that
// come back edited, invented, or from another person's conversation.

/** JSON with object keys sorted at every level, so member order never changes a signature. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const entries = Object.keys(value as object)
    .sort()
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .map((k) => JSON.stringify(k) + ':' + canonicalJson((value as Record<string, unknown>)[k]));
  return '{' + entries.join(',') + '}';
}

const encoder = new TextEncoder();

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function base64Url(bytes: Uint8Array): string {
  let raw = '';
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(text)) return null; // 32 bytes
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '=');
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const message = (userKey: string, item: unknown) => encoder.encode('stockpilot-item-v1\n' + userKey + '\n' + canonicalJson(item));

export class ItemSigner {
  private key: Promise<CryptoKey>;
  constructor(secret: string) {
    this.key = hmacKey(secret);
  }

  async sign(userKey: string, item: unknown): Promise<string> {
    return base64Url(new Uint8Array(await crypto.subtle.sign('HMAC', await this.key, message(userKey, item))));
  }

  /** Constant-time check (WebCrypto verify). */
  async verify(userKey: string, item: unknown, sig: unknown): Promise<boolean> {
    const bytes = typeof sig === 'string' ? fromBase64Url(sig) : null;
    if (!bytes) return false;
    return crypto.subtle.verify('HMAC', await this.key, bytes, message(userKey, item));
  }
}
