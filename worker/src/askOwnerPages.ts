// Pages of the owner-only AI test (docs/ai/OWNER_TEST_PROPOSAL.md). The Worker serves the owner's AI
// build of the app only to a person whose Cloudflare Access sign-in it verifies itself and who is on
// the AI list, the same check the gateway makes. So even a mistake in the Access settings exposes
// nothing: before the owner adds the Access settings and his address, every page is refused.
// No Cloudflare imports here, so the unit tests run in Node.

import type { GatewayConfig } from './gateway/config';
import { accessToken, verifyAccess, type AccessKeys } from './gateway/identity';

/**
 * The only inline script the app has: the theme script in index.html, which runs before first paint.
 * worker/test/ask-owner.test.ts fails if index.html changes without this hash, and the upload
 * workflow checks it against the built page.
 */
export const THEME_SCRIPT_HASH = "'sha256-vmoLrNMkLahplkoWAik1DxC+wDmDivT2n02NMQQILsM='";

export const PAGE_CSP = [
  "default-src 'self'",
  `script-src 'self' ${THEME_SCRIPT_HASH}`,
  // React sets style attributes; nothing here can run code.
  "style-src 'self' 'unsafe-inline'",
  // Item photos are shown from blob: addresses; icons can be data: addresses.
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'self'",
].join('; ');

export const PAGE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': PAGE_CSP,
  // The microphone is for voice and dictation; the camera for item photos.
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // One person, a few days: never let a page or file outlive an upload in a cache.
  'Cache-Control': 'no-store',
};

export interface PageDeps {
  config: GatewayConfig;
  keys: AccessKeys | null;
  assets: { fetch(request: Request): Promise<Response> };
  now: number;
}

function plain(status: number, text: string): Response {
  return new Response(text + '\n', {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

/** Any path outside /api/ai/: a file of the app, for the signed-in owner only. */
export async function servePage(request: Request, deps: PageDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return plain(405, 'Not allowed.');
  const { config, keys } = deps;
  if (!config.access || !keys || config.pepper.length < 32 || config.users.size === 0) {
    return plain(503, 'This test address is not set up yet.');
  }
  const verified = await verifyAccess(accessToken(request.headers), config.access, keys, config.pepper, deps.now);
  if (!verified.ok) {
    return verified.error === 'keys_unavailable'
      ? plain(503, 'The sign-in check is unavailable. Try again in a minute.')
      : plain(403, 'Sign in with the owner account.');
  }
  if (!config.users.has(verified.identity.email)) return plain(403, 'This address is for the owner only.');
  const asset = await deps.assets.fetch(request);
  const response = new Response(asset.body, asset);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) response.headers.set(name, value);
  return response;
}
