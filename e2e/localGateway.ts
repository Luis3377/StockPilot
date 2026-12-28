import { test as base, expect, type Page } from '@playwright/test';
import { createServer, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { handleGateway } from '../worker/src/gateway/handler';
import { accessJwt, ENV, harness, type Harness } from '../worker/test/gatewayHelpers';

// One origin per test. Only the Access issuer, SQLite storage and upstream are fixtures.
// The browser uses its real fetch, including cancellation and incremental SSE delivery.
type Upstream = (input: Record<string, unknown>[], response: ServerResponse) => void;
export type LocalGateway = Harness & { signInAs: (email: string) => Promise<void>; rawChat: string[]; respond: Upstream; onExtract?: (body: string) => void; requests: string[]; origin: string };
export const test = base.extend<{ continuity: boolean; voiceEnabled: boolean; attachmentsEnabled: boolean; gateway: LocalGateway }>({
  continuity: false,
  attachmentsEnabled: false,
  voiceEnabled: false,
  gateway: async ({ voiceEnabled, attachmentsEnabled, continuity }, use) => {
    const h = harness({ ...ENV, ...(continuity && { CONSENT_VERSION:'2027-01-v2', AI_CONTINUITY_ENABLED:'true' }), APP_ORIGIN: '',
      ...(attachmentsEnabled && { CONSENT_VERSION:'2027-01-v3', AI_ATTACHMENTS_ENABLED:'true' }),
      ...(voiceEnabled && { AI_VOICE_DAY_MINUTES: '10', AI_VOICE_MONTH_MINUTES: '60' }) });
    let jwt = await accessJwt('tester@example.com');
    const requests: string[] = [];
    // Another person, signed in from now on, who has agreed to the current consent version. The
    // server then gives a different userScope, as it would for a real second person.
    const signInAs = async (email: string) => {
      jwt = await accessJwt(email);
      const version = h.deps.config.consentVersion;
      const agreed = await handleGateway(new Request(fixture.origin + '/api/ai/consent', { method: 'POST',
        headers: { 'Cf-Access-Jwt-Assertion': jwt, Origin: fixture.origin, 'Content-Type': 'application/json', 'X-StockPilot-Consent': version },
        body: JSON.stringify({ version }) }), h.deps);
      expect(agreed.status).toBe(200);
    };
    const fixture: LocalGateway = Object.assign(h, { requests, signInAs, rawChat:[] as string[], origin: '', respond: (() => { throw Error('Unexpected upstream'); }) as Upstream });
    const errors: unknown[] = [];
    const server = createServer((req, res) => {
      const controller = new AbortController();
      res.on('close', () => { if (!res.writableEnded) controller.abort(); });
      async function serve() {
        const path = new URL(req.url!, origin).pathname;
        if (path === '/v1/responses') {
          const parts = [];
          for await (const chunk of req) parts.push(chunk);
          const body = JSON.parse(Buffer.concat(parts).toString());
          h.sent.push({ body });
          fixture.respond(body.input, res);
          return;
        }
        if (!path.startsWith('/api/ai/')) {
          const file = path === '/' ? '/index.html' : path;
          const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
          const data = await readFile('dist-ask-test' + file).catch(() => null);
          res.writeHead(data ? 200 : 404, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
          res.end(data);
          return;
        }
        requests.push(req.method + ' ' + path);
        const headers = new Headers();
        for (const key of ['origin', 'content-type', 'sec-fetch-site', 'x-stockpilot-consent', 'x-stockpilot-build']) {
          const value = req.headers[key];
          if (typeof value === 'string') headers.set(key, value);
        }
        headers.set('Cf-Access-Jwt-Assertion', jwt);
        const parts = [];
        for await (const chunk of req) parts.push(chunk);
        let body = parts.length ? Buffer.concat(parts).toString() : undefined;
        if (path === '/api/ai/attachments/extract' && body) fixture.onExtract?.(body);
        // The Worker itself checks and formats quotes (contract §12); this only records what was sent.
        if (continuity && path === '/api/ai/chat' && body) fixture.rawChat.push(body);
        const response = await handleGateway(new Request(origin + path, { headers, method: req.method,
          body, signal: controller.signal }), h.deps);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        const reader = response.body?.getReader();
        if (reader) {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            if (!res.destroyed) res.write(chunk.value);
          }
        }
        res.end();
      }
      serve().catch(error => { errors.push(error); res.destroy(); });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing loopback listener');
    const origin = 'http://127.0.0.1:' + addr.port;
    h.deps.provider = (body, signal) => fetch(origin + '/v1/responses', { method: 'POST', body, signal, redirect: 'error' });
    fixture.origin = origin;
    try { await use(fixture); } finally {
      server.close();
      server.closeAllConnections();
      await h.settle();
      expect(errors).toEqual([]);
    }
  },
  baseURL: async ({ gateway }, use) => { await use(gateway.origin); },
  page: async ({ page, baseURL }, use) => {
    const outside: string[] = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      outside.push(url.origin);
      return route.abort();
    });
    await use(page);
    expect(outside).toEqual([]);
  },
});
