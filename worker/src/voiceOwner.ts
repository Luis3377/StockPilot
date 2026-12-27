import { DurableObject } from 'cloudflare:workers';
import { closeVoice } from './voiceClose';
import { voiceRequest, type OwnerConfig } from './voiceSession';

interface Env extends OwnerConfig {
  TRIALS: DurableObjectNamespace<VoiceTrial>;
  ASSETS: Fetcher;
}

// One Durable Object per approved trial. Concurrent tabs share its atomic
// reservation. Different trials cannot overwrite each other's alarms.
export class VoiceTrial extends DurableObject<Env> {
  claim() {
    return this.ctx.storage.transaction(async tx => {
      if (await tx.get('used')) return false;
      await tx.put('used', true);
      return true;
    });
  }

  async arm(sessionId: string, at: number) {
    await this.ctx.storage.transaction(async tx => {
      await tx.put('session', sessionId);
      await tx.setAlarm(at);
    });
  }

  async alarm(info?: AlarmInvocationInfo) {
    const id = await this.ctx.storage.get<string>('session');
    if (!id) return;
    // Attempt shutdown even if new admissions have since been disabled.
    const key = this.env.OPENAI_API_KEY;
    const confirmed = key && await closeVoice(id, key).catch(() => false);
    if (!confirmed && (info?.retryCount ?? 0) < 6) {
      throw new Error('Voice shutdown unconfirmed. Retry closing the existing session.');
    }
    await this.ctx.storage.transaction(async tx => {
      await tx.put('shutdown', confirmed ? 'confirmed' : 'unconfirmed');
      await tx.delete('session');
    });
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.protocol !== 'https:' || env.OWNER_ORIGIN !== url.origin) return new Response(null, { status: 403 });
    if (url.pathname.startsWith('/voice/')) {
      const trial = env.TRIALS.get(env.TRIALS.idFromName('owner:' + env.TRIAL_ID));
      const response = voiceRequest(req, env, trial);
      // Finish scheduling the alarm even if the browser drops during creation.
      ctx.waitUntil(response.then(() => undefined));
      return response;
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
