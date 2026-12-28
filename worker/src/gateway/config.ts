// Gateway settings from the Worker's environment (contract §8). Fails closed: AI is off unless
// it is switched on, has a key, a priced model, Cloudflare Access settings, both server secrets
// and every limit, each within range. The reasons are listed for the owner, never shown to people.

import { ATTACHMENT_CONSENT } from '../../../src/ai/assistant/consent';
import { CONTINUITY_CONSENTS } from './continuity';
import { MAX_MONTHLY_BUDGET_USD } from '../config';
import { IMAGE_TOKENS, PRICES, VOICE_PRICES, type Price } from './cost';
import { emailList, type AccessConfig } from './identity';
import type { GatewayLimits } from './ledger';

export interface GatewayEnv {
  AI_ENABLED?: string;
  OPENAI_API_KEY?: string;
  AI_MODEL?: string;
  AI_REASONING_EFFORT?: string;
  AI_MAX_OUTPUT_TOKENS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  USER_KEY_PEPPER?: string;
  STATE_SIGNING_KEY?: string;
  AI_USERS?: string;
  AI_OWNERS?: string;
  CONSENT_VERSION?: string;
  ALLOW_REAL_RECORDS?: string;
  APP_ORIGIN?: string;
  AI_PERSON_DAY_USD?: string;
  AI_PERSON_MONTH_USD?: string;
  AI_PERSON_TURNS_PER_MINUTE?: string;
  AI_PERSON_REQUESTS_PER_MINUTE?: string;
  AI_TOTAL_DAY_USD?: string;
  AI_TOTAL_MONTH_USD?: string;
  AI_VOICE_DAY_MINUTES?: string;
  AI_VOICE_MONTH_MINUTES?: string;
  AI_VOICE_MODEL?: string;
  AI_VOICE_MAX_CALL_MINUTES?: string;
  AI_ATTACHMENTS_ENABLED?: string;
  AI_CONTINUITY_ENABLED?: string;
  AI_ATTACHMENT_MAX_PAGES?: string;
  AI_PERSON_DOCUMENTS_PER_DAY?: string;
}

export interface VoiceConfig {
  /** Live voice allowed: chat ready, a priced live model, voice minutes above 0. */
  ready: boolean;
  problems: string[];
  model: string;
  microsPerSecond: number;
  blockSeconds: number;
  maxCallSeconds: number;
}

/** Reading documents and item photos (docs/ai/ATTACHMENTS.md §3, §5). */
export interface AttachmentConfig {
  /** Allowed: chat ready, switched on, and the model has an image-token rule in cost.ts. */
  ready: boolean;
  problems: string[];
  maxPages: number;
  maxPhotos: number;
  maxSide: number;
  maxImageBytes: number;
  maxTotalBytes: number;
  mediaTypes: readonly string[];
  documentsPerDay: number;
  patchMultiplier: number;
}

export const ATTACHMENT_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** At most 12 MB of images, in base64 (4 characters per 3 bytes), plus room for the JSON around them. */
export const ATTACHMENT_MAX_BODY_BYTES = 17 * 1024 * 1024;
export const ATTACHMENT_MAX_OUTPUT_TOKENS = 4000;
/** No answer within this time ends the request (ai_timeout). Reading ten pages takes longer than chat. */
export const ATTACHMENT_TIMEOUT_MS = 90_000;

/** A call is reserved in blocks of this many seconds (contract §9.1). */
export const VOICE_BLOCK_SECONDS = 60;
/** OpenAI must create the call within this time. */
export const VOICE_CREATE_TIMEOUT_MS = 15_000;
export const MAX_OFFER_BYTES = 65_536;

export interface RequestLimits {
  maxMessageChars: number;
  maxItems: number;
  maxRequestBytes: number;
  maxToolRounds: number;
}

export const REQUEST_LIMITS: RequestLimits = { maxMessageChars: 4000, maxItems: 80, maxRequestBytes: 262_144, maxToolRounds: 6 };
export const MAX_TOOL_OUTPUT_CHARS = 16_384;
/** No answer within this time ends the call (ai_timeout). */
export const PROVIDER_TIMEOUT_MS = 60_000;

export interface GatewayConfig {
  /** AI calls allowed (switched on and fully configured). */
  ready: boolean;
  /** Why not, for the owner's report and logs. */
  problems: string[];
  /** Identity can be checked (needed even while AI is off, to answer the status call). */
  access: AccessConfig | null;
  pepper: string;
  signingKey: string;
  users: Set<string>;
  owners: Set<string>;
  consentVersion: string;
  allowRealRecords: boolean;
  /** The app's own origin; requests from anywhere else are refused. */
  origin: string | null;
  apiKey: string;
  model: string;
  price: Price | null;
  effort: 'low' | 'medium' | 'high';
  maxOutputTokens: number;
  limits: GatewayLimits;
  request: RequestLimits;
  voice: VoiceConfig;
  attachments: AttachmentConfig;
  /** Quotes between voice and text (contract §12): switched on, and chat ready. */
  continuity: boolean;
}

const MICROS = 1_000_000;

export function loadGatewayConfig(env: GatewayEnv): GatewayConfig {
  const problems: string[] = [];
  const text = (v: string | undefined) => (v ?? '').trim();

  const enabled = text(env.AI_ENABLED) === 'true';
  if (!enabled) problems.push('AI_ENABLED is not "true"');
  const apiKey = text(env.OPENAI_API_KEY);
  if (!apiKey) problems.push('OPENAI_API_KEY is not set');
  const model = text(env.AI_MODEL);
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : null;
  if (!price) problems.push('AI_MODEL has no price in cost.ts');
  const effortText = text(env.AI_REASONING_EFFORT) || 'low';
  const effort = (['low', 'medium', 'high'] as const).find((e) => e === effortText) ?? 'low';
  if (effort !== effortText) problems.push('AI_REASONING_EFFORT must be low, medium or high');
  const maxOutputTokens = whole(env.AI_MAX_OUTPUT_TOKENS, 1500);
  if (maxOutputTokens === null || maxOutputTokens < 256 || maxOutputTokens > 4000) problems.push('AI_MAX_OUTPUT_TOKENS must be 256 to 4000');

  const team = text(env.ACCESS_TEAM_DOMAIN).replace(/\/$/, '');
  const aud = text(env.ACCESS_AUD);
  const access = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) && aud ? { teamDomain: team, audience: aud } : null;
  if (!access) problems.push('ACCESS_TEAM_DOMAIN or ACCESS_AUD is missing or malformed');
  const pepper = text(env.USER_KEY_PEPPER);
  const signingKey = text(env.STATE_SIGNING_KEY);
  if (pepper.length < 32) problems.push('USER_KEY_PEPPER must be at least 32 characters');
  if (signingKey.length < 32) problems.push('STATE_SIGNING_KEY must be at least 32 characters');
  if (pepper && pepper === signingKey) problems.push('USER_KEY_PEPPER and STATE_SIGNING_KEY must differ');

  const owners = emailList(env.AI_OWNERS);
  const users = emailList(env.AI_USERS);
  for (const o of owners) users.add(o);
  if (users.size === 0) problems.push('AI_USERS and AI_OWNERS are empty');
  const consentVersion = text(env.CONSENT_VERSION);
  if (!/^[0-9]{4}-[0-9]{2}-v[0-9]{1,3}$/.test(consentVersion)) problems.push('CONSENT_VERSION must look like 2027-01-v1');
  const origin = text(env.APP_ORIGIN) || null;
  if (origin !== null && !/^https:\/\/[^/\s]+$/.test(origin)) problems.push('APP_ORIGIN must be an https origin');

  const dollars = (name: keyof GatewayEnv, max: number) => {
    const raw = text(env[name]);
    const value = /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : Number.NaN;
    if (!(value >= 0 && value <= max)) {
      problems.push(`${name} must be a dollar amount from 0 to ${max}`);
      return 0;
    }
    return Math.round(value * MICROS);
  };
  const totalMonth = dollars('AI_TOTAL_MONTH_USD', MAX_MONTHLY_BUDGET_USD);
  const totalDay = dollars('AI_TOTAL_DAY_USD', MAX_MONTHLY_BUDGET_USD);
  const personMonth = dollars('AI_PERSON_MONTH_USD', MAX_MONTHLY_BUDGET_USD);
  const personDay = dollars('AI_PERSON_DAY_USD', MAX_MONTHLY_BUDGET_USD);
  if (totalDay > totalMonth) problems.push('AI_TOTAL_DAY_USD is above AI_TOTAL_MONTH_USD');
  if (personMonth > totalMonth) problems.push('AI_PERSON_MONTH_USD is above AI_TOTAL_MONTH_USD');
  if (personDay > personMonth) problems.push('AI_PERSON_DAY_USD is above AI_PERSON_MONTH_USD');
  const turnsPerMinute = whole(env.AI_PERSON_TURNS_PER_MINUTE, null);
  if (turnsPerMinute === null || turnsPerMinute < 1 || turnsPerMinute > 60) problems.push('AI_PERSON_TURNS_PER_MINUTE must be 1 to 60');
  const requestsPerMinute = whole(env.AI_PERSON_REQUESTS_PER_MINUTE, null);
  // One question with every tool round allowed must always fit in the raw ceiling.
  const oneTurn = REQUEST_LIMITS.maxToolRounds + 1;
  if (requestsPerMinute === null || requestsPerMinute < oneTurn || requestsPerMinute > 240) problems.push(`AI_PERSON_REQUESTS_PER_MINUTE must be ${oneTurn} to 240`);
  else if (turnsPerMinute !== null && requestsPerMinute < turnsPerMinute) problems.push('AI_PERSON_REQUESTS_PER_MINUTE is below AI_PERSON_TURNS_PER_MINUTE');
  const voiceDay = whole(env.AI_VOICE_DAY_MINUTES, null);
  const voiceMonth = whole(env.AI_VOICE_MONTH_MINUTES, null);
  if (voiceDay === null || voiceDay > 600) problems.push('AI_VOICE_DAY_MINUTES must be 0 to 600');
  if (voiceMonth === null || voiceMonth > 6000) problems.push('AI_VOICE_MONTH_MINUTES must be 0 to 6000');
  if (voiceDay !== null && voiceMonth !== null && voiceDay > voiceMonth) problems.push('AI_VOICE_DAY_MINUTES is above AI_VOICE_MONTH_MINUTES');

  const voiceProblems: string[] = [];
  const voiceModel = text(env.AI_VOICE_MODEL) || 'gpt-live-1.2';
  const voicePrice = Object.hasOwn(VOICE_PRICES, voiceModel) ? VOICE_PRICES[voiceModel] : null;
  if (!voicePrice) voiceProblems.push('AI_VOICE_MODEL has no price in cost.ts');
  if (!voiceDay || !voiceMonth) voiceProblems.push('AI_VOICE_DAY_MINUTES and AI_VOICE_MONTH_MINUTES are 0');
  const maxCall = whole(env.AI_VOICE_MAX_CALL_MINUTES, 10);
  if (maxCall === null || maxCall < 1 || maxCall > 15) voiceProblems.push('AI_VOICE_MAX_CALL_MINUTES must be 1 to 15');
  const attachmentProblems: string[] = [];
  if (text(env.AI_ATTACHMENTS_ENABLED) !== 'true') attachmentProblems.push('AI_ATTACHMENTS_ENABLED is not "true"');
  else if (consentVersion !== ATTACHMENT_CONSENT) attachmentProblems.push('CONSENT_VERSION must be ' + ATTACHMENT_CONSENT + ' for attachments');
  const imageRule = Object.hasOwn(IMAGE_TOKENS, model) ? IMAGE_TOKENS[model] : null;
  if (!imageRule) attachmentProblems.push('AI_MODEL has no image-token rule in cost.ts');
  const maxPages = whole(env.AI_ATTACHMENT_MAX_PAGES, 10);
  if (maxPages === null || maxPages < 1 || maxPages > 20) attachmentProblems.push('AI_ATTACHMENT_MAX_PAGES must be 1 to 20');
  const documentsPerDay = whole(env.AI_PERSON_DOCUMENTS_PER_DAY, 30);
  if (documentsPerDay === null || documentsPerDay < 1 || documentsPerDay > 200) attachmentProblems.push('AI_PERSON_DOCUMENTS_PER_DAY must be 1 to 200');
  const attachments: AttachmentConfig = {
    ready: problems.length === 0 && attachmentProblems.length === 0,
    problems: attachmentProblems,
    maxPages: maxPages ?? 10,
    maxPhotos: 4,
    maxSide: 2048,
    maxImageBytes: 2 * 1024 * 1024,
    maxTotalBytes: 12 * 1024 * 1024,
    mediaTypes: ATTACHMENT_MEDIA_TYPES,
    documentsPerDay: documentsPerDay ?? 30,
    patchMultiplier: imageRule?.patchMultiplier ?? 0,
  };

  const voice: VoiceConfig = {
    ready: problems.length === 0 && voiceProblems.length === 0,
    problems: voiceProblems,
    model: voiceModel,
    microsPerSecond: voicePrice?.microsPerSecond ?? 0,
    blockSeconds: VOICE_BLOCK_SECONDS,
    maxCallSeconds: (maxCall ?? 10) * 60,
  };

  return {
    voice,
    attachments,
    // Only a consent that told people about it (contract §12.6): v2, or v3, which covers attachments too.
    continuity: problems.length === 0 && text(env.AI_CONTINUITY_ENABLED) === 'true' && CONTINUITY_CONSENTS.includes(consentVersion),
    ready: problems.length === 0,
    problems,
    access,
    pepper,
    signingKey,
    users,
    owners,
    consentVersion,
    allowRealRecords: text(env.ALLOW_REAL_RECORDS) === 'true',
    origin,
    apiKey,
    model,
    price,
    effort,
    maxOutputTokens: maxOutputTokens ?? 1500,
    limits: {
      personDayMicros: personDay,
      personMonthMicros: personMonth,
      personTurnsPerMinute: turnsPerMinute ?? 1,
      personRequestsPerMinute: requestsPerMinute ?? oneTurn,
      totalDayMicros: totalDay,
      totalMonthMicros: totalMonth,
      voiceDaySeconds: (voiceDay ?? 0) * 60,
      voiceMonthSeconds: (voiceMonth ?? 0) * 60,
      documentsPerDay: documentsPerDay ?? 30,
    },
    request: REQUEST_LIMITS,
  };
}

function whole(value: string | undefined, fallback: number | null): number | null {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;
  return /^\d{1,6}$/.test(raw) ? Number(raw) : null;
}
