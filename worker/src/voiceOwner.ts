import { DurableObject } from 'cloudflare:workers';
import { voiceRequest, type OwnerConfig } from './voiceSession';

interface Env extends OwnerConfig {
  TRIALS: DurableObjectNamespace<VoiceTrial>;
  ASSETS: Fetcher;
}

// Serialized by the singleton's synchronous SQL statement, even across tabs.
export class VoiceTrial extends DurableObject<Env> {
  claim(id: string) {
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY)');
    return sql.exec('INSERT OR IGNORE INTO used VALUES (?) RETURNING id', id).toArray().length === 1;
  }
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (url.protocol !== 'https:' || env.OWNER_ORIGIN !== url.origin) return new Response(null, { status: 403 });
    if (url.pathname.startsWith('/voice/')) {
      return voiceRequest(req, env, id => env.TRIALS.get(env.TRIALS.idFromName('owner')).claim(id));
    }
    const asset = await env.ASSETS.fetch(req);
    const res = new Response(asset.body, asset);
    res.headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; media-src 'self' blob:");
    res.headers.set('Permissions-Policy', 'camera=(), microphone=(self)');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('Cache-Control', 'no-store');
    return res;
  },
} satisfies ExportedHandler<Env>;
