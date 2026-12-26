// Local workerd with all outbound traffic intercepted. Run from worker/ after npm ci.
// Miniflare and esbuild come from the pinned Wrangler installation.
import { Miniflare, convertV4MiniflareOptions, WebSocketPair, Response } from 'miniflare';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const built = await build({
  // Shorten the alarm delay only in this in-memory Worker bundle.
  stdin: { resolveDir: process.cwd(), contents: `
    export { default } from './src/voiceOwner.ts';
    import { VoiceTrial as Trial } from './src/voiceOwner.ts';
    export class VoiceTrial extends Trial {
      // Only this local test subclass exposes a state check.
      async fetch() {
        return Response.json({
          status: await this.ctx.storage.get('shutdown'),
          retained: !!await this.ctx.storage.get('session'),
        });
      }
      async arm(id, deadline) {
        if (deadline > Date.now() + 180000) throw new Error('Unexpected cutoff');
        return super.arm(id, Date.now() + 500);
      }
    }
  ` },
  format: 'esm', bundle: true, write: false,
  external: ['cloudflare:workers'], platform: 'browser',
});
const origin = 'https://owner.example';
let calls = 0;
let attempts = 0;
const { promise: closed, resolve: confirmClose } = Promise.withResolvers();
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: 'test', modules: true, script: built.outputFiles[0].text,
  compatibilityDate: '2026-10-01',
  durableObjects: { TRIALS: { className: 'VoiceTrial', useSQLite: true } },
  bindings: {
    VOICE_ENABLED: 'true', OWNER_ORIGIN: origin, TRIAL_ID: 'one',
    VOICE_PASS: 'f'.repeat(64), OPENAI_API_KEY: 'mock',
  },
  outboundService: async request => {
    if (request.url === 'https://api.openai.com/v1/live/sessions/sess_mock/attach') {
      assert.equal(request.headers.get('Authorization'), 'Bearer mock');
      assert.equal(request.headers.get('Upgrade'), 'websocket');
      if (++attempts === 1) return new Response(null, { status: 503 });
      const [client, server] = Object.values(new WebSocketPair());
      server.accept();
      server.addEventListener('message', message => {
        assert.deepEqual(JSON.parse(message.data), { type: 'session.close' });
        server.send(JSON.stringify({ type: 'session.closed' }));
        confirmClose();
      });
      return new Response(null, { status: 101, webSocket: client });
    }
    calls++;
    assert.equal(request.url, 'https://api.openai.com/v1/live/sessions');
    return Response.json({ session: { id: 'sess_mock' }, transport: { sdp: 'v=0 mock' } });
  },
}] }));
try {
  await mf.ready;
  const issue = () => mf.dispatchFetch(origin + '/voice/session', {
    method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer ' + 'f'.repeat(64), 'Content-Type': 'application/sdp' },
    body: 'v=0\r\nm=audio 9 a\r\nm=application 9 b\r\n',
  });
  const results = await Promise.all([issue(), issue(), issue()]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409, 409]);
  assert.equal(calls, 1);
  await Promise.race([closed, new Promise((_, reject) => {
    setTimeout(() => reject(new Error('No server close command')), 15000).unref();
  })]);
  const trials = await mf.getDurableObjectNamespace('TRIALS', 'test');
  const trial = trials.get(trials.idFromName('owner:one'));
  let state;
  for (let i = 0; i < 50; i++) {
    state = await (await trial.fetch(origin)).json();
    if (state.status) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.deepEqual(state, { status: 'confirmed', retained: false });
  assert.equal(attempts, 2);
  assert.equal(calls, 1);
  console.log('Three concurrent requests, one simulated voice session and a retried server shutdown.');
} finally {
  await mf.dispose();
}
