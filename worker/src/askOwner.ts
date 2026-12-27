// Worker entry for the owner-only AI test (docs/ai/OWNER_TEST_PROPOSAL.md, config
// wrangler.ask-owner.toml): one Worker, "stockpilot-ask-owner", serving the owner's AI build of the
// app and the gateway's /api/ai/* from one address, so one Access sign-in covers both. It is
// separate from the live scanner, the beta, production and stockpilot-owner-voice, and shares
// nothing with them. Ships with AI switched off; only an approved stage upload turns chat or voice on.

import gateway, { GatewayLedger, gatewaySetup, type Env as GatewayWorkerEnv } from './gateway/index';
import { servePage } from './askOwnerPages';

// The usage ledger (and the voice cutoff) is the gateway's own Durable Object.
export { GatewayLedger };

interface Env extends GatewayWorkerEnv {
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname.startsWith('/api/ai/')) return gateway.fetch(request, env, ctx);
    const { config, keys } = gatewaySetup(env);
    return servePage(request, { config, keys, assets: env.ASSETS, now: Date.now() });
  },
} satisfies ExportedHandler<Env>;
