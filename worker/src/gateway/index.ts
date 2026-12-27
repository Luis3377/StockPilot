// Worker entry for the AI gateway (contract §2): a separate Worker from the live scanner, with its
// own Durable Object ledger. It serves only /api/ai/*. Ships with AI switched off; nothing here
// calls a provider until the owner sets AI_ENABLED, the key and every limit.

import { DurableObject } from 'cloudflare:workers';
import { loadGatewayConfig, type GatewayConfig, type GatewayEnv } from './config';
import { handleGateway, type GatewayLedgerApi } from './handler';
import { AccessKeys } from './identity';
import { GatewayLedgerCore } from './ledger';
import { openAiProvider } from './openai';
import { ItemSigner } from './sign';

export interface Env extends GatewayEnv {
  GATEWAY_LEDGER: DurableObjectNamespace<GatewayLedger>;
}

/** One global instance serializes every allowance check and update (see ledger.ts). */
export class GatewayLedger extends DurableObject<Env> {
  private core: GatewayLedgerCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new GatewayLedgerCore(ctx.storage.sql);
  }
  begin(args: Parameters<GatewayLedgerCore['begin']>[0]) {
    return this.core.begin(args);
  }
  finish(args: Parameters<GatewayLedgerCore['finish']>[0]) {
    return this.core.finish(args);
  }
  extendVoice(args: Parameters<GatewayLedgerCore['extendVoice']>[0]) {
    return this.core.extendVoice(args);
  }
  allowance(userKey: string, limits: GatewayConfig['limits'], now: number) {
    return this.core.allowance(userKey, limits, now);
  }
  budgetExhausted(limits: GatewayConfig['limits'], now: number) {
    return this.core.budgetExhausted(limits, now);
  }
  pauseState() {
    return this.core.pauseState();
  }
  pause(reason: string, now: number) {
    return this.core.pause(reason, now);
  }
  resume() {
    return this.core.resume();
  }
  setConsent(userKey: string, label: string, version: string, now: number) {
    this.core.setConsent(userKey, label, version, now);
  }
  withdrawConsent(userKey: string) {
    this.core.withdrawConsent(userKey);
  }
  consentOf(userKey: string) {
    return this.core.consentOf(userKey);
  }
  report(limits: GatewayConfig['limits'], now: number) {
    return this.core.report(limits, now);
  }
}

// Per Worker instance: the Access key cache and the signer survive between requests.
let cached: { env: Env; config: GatewayConfig; keys: AccessKeys | null; signer: ItemSigner } | null = null;

function setup(env: Env) {
  if (cached?.env !== env) {
    const config = loadGatewayConfig(env);
    cached = { env, config, keys: config.access ? new AccessKeys(config.access) : null, signer: new ItemSigner(config.signingKey || crypto.randomUUID()) };
  }
  return cached;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/ai/')) return new Response('Not found', { status: 404 });
    const { config, keys, signer } = setup(env);
    return handleGateway(request, {
      config,
      ledger: env.GATEWAY_LEDGER.get(env.GATEWAY_LEDGER.idFromName('global')) as unknown as GatewayLedgerApi,
      keys,
      signer,
      provider: openAiProvider(config.apiKey),
      now: () => Date.now(),
      uuid: () => crypto.randomUUID(),
      waitUntil: (work) => ctx.waitUntil(work),
      // Codes and numbers only (see LogEntry); visible with `wrangler tail`.
      log: (entry) => console.log(JSON.stringify(entry)),
    });
  },
} satisfies ExportedHandler<Env>;
