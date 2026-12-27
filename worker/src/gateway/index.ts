// Worker entry for the AI gateway (contract §2): a separate Worker from the live scanner, with its
// own Durable Object ledger. It serves only /api/ai/*. Ships with AI switched off; nothing here
// calls a provider until the owner sets AI_ENABLED, the key and every limit.

import { DurableObject } from 'cloudflare:workers';
import { loadGatewayConfig, type GatewayConfig, type GatewayEnv } from './config';
import { handleGateway, type GatewayLedgerApi } from './handler';
import { openAiLive } from './voice';
import { runCutoff } from './voiceRoutes';
import { AccessKeys } from './identity';
import { GatewayLedgerCore } from './ledger';
import { openAiProvider } from './openai';
import { ItemSigner } from './sign';

export interface Env extends GatewayEnv {
  GATEWAY_LEDGER: DurableObjectNamespace<GatewayLedger>;
}

/**
 * One global instance serializes every allowance check and update (see ledger.ts). It also owns
 * the voice cutoff: one alarm, set to the earliest moment a call must be closed, rescheduled after
 * every change to a call and before the method returns, so no call runs without a cutoff.
 */
export class GatewayLedger extends DurableObject<Env> {
  private core: GatewayLedgerCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new GatewayLedgerCore(ctx.storage.sql);
  }

  private async reschedule() {
    const at = this.core.nextCallDeadline();
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }
  async startCall(args: Parameters<GatewayLedgerCore['startCall']>[0]) {
    const r = this.core.startCall(args);
    await this.reschedule();
    return r;
  }
  async armCall(callId: string, upstreamId: string) {
    const r = this.core.armCall(callId, upstreamId);
    await this.reschedule();
    return r;
  }
  async renewCall(args: Parameters<GatewayLedgerCore['renewCall']>[0]) {
    const r = this.core.renewCall(args);
    await this.reschedule();
    return r;
  }
  claimClose(userKey: string, callId: string | null) {
    return this.core.claimClose(userKey, callId);
  }
  async endCall(args: Parameters<GatewayLedgerCore['endCall']>[0]) {
    const r = this.core.endCall(args);
    await this.reschedule();
    return r;
  }
  dueCalls(now: number) {
    return this.core.dueCalls(now);
  }
  activeCalls() {
    return this.core.activeCalls();
  }
  voiceOff() {
    return this.core.voiceOff();
  }

  /** The cutoff. Runs even with AI paused or switched off: a running call must always end. */
  async alarm() {
    const config = loadGatewayConfig(this.env);
    const api = this as unknown as GatewayLedgerApi;
    await runCutoff(api, openAiLive(config.apiKey), config.voice.microsPerSecond, () => Date.now(), (entry) => console.log(JSON.stringify(entry)));
    await this.reschedule();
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

/** The configuration and Access key cache for this Worker instance (also used by askOwner.ts for its pages). */
export function gatewaySetup(env: Env) {
  if (cached?.env !== env) {
    const config = loadGatewayConfig(env);
    cached = { env, config, keys: config.access ? new AccessKeys(config.access) : null, signer: new ItemSigner(config.signingKey || crypto.randomUUID()) };
  }
  return cached;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/ai/')) return new Response('Not found', { status: 404 });
    const { config, keys, signer } = gatewaySetup(env);
    return handleGateway(request, {
      config,
      ledger: env.GATEWAY_LEDGER.get(env.GATEWAY_LEDGER.idFromName('global')) as unknown as GatewayLedgerApi,
      keys,
      signer,
      provider: openAiProvider(config.apiKey),
      live: openAiLive(config.apiKey),
      now: () => Date.now(),
      uuid: () => crypto.randomUUID(),
      waitUntil: (work) => ctx.waitUntil(work),
      // Codes and numbers only (see LogEntry); visible with `wrangler tail`.
      log: (entry) => console.log(JSON.stringify(entry)),
    });
  },
} satisfies ExportedHandler<Env>;
