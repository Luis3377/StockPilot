// Local workerd with all outbound traffic intercepted. Run from worker/ after npm ci.
// Miniflare and esbuild come from the pinned Wrangler installation.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const built = await build({
  entryPoints: ['src/voiceOwner.ts'], format: 'esm', bundle: true, write: false,
  external: ['cloudflare:workers'], platform: 'browser',
});
const origin = 'https://owner.example';
let calls = 0;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: 'test', modules: true, script: built.outputFiles[0].text,
  compatibilityDate: '2026-10-01',
  durableObjects: { TRIALS: { className: 'VoiceTrial', useSQLite: true } },
  bindings: {
    VOICE_ENABLED: 'true', OWNER_ORIGIN: origin, TRIAL_ID: 'one',
    VOICE_PASS: 'f'.repeat(64), OPENAI_API_KEY: 'mock',
  },
  outboundService: async request => {
    calls++;
    assert.equal(request.url, 'https://api.openai.com/v1/live/sessions');
    return Response.json({ transport: { sdp: 'v=0 mock' } });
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
  console.log('Three concurrent requests, one simulated voice session.');
} finally {
  await mf.dispose();
}
