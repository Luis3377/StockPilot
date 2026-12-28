// What an AI call can cost at most, and what it did cost (contract §8).
//
// Prices are in code, pinned by a test, so a price change is a reviewed commit and a model
// without a price is refused. Amounts are micro-dollars: a price of $X per million tokens is
// X micro-dollars per token.

export interface Price {
  input: number;
  cachedInput: number;
  /**
   * Input tokens written to the prompt cache. The gateway never sets a cache lifetime, so OpenAI
   * writes for the default 30 minutes, at 1.25 times the input price (prompt-caching guide). A
   * 12-hour write costs 2.5 times; the gateway never asks for one, and one would be an overrun.
   */
  cacheWrite: number;
  output: number;
}

/**
 * OpenAI's prices per million tokens: input, cached input and output checked by Cowork on
 * OpenAI's pricing page on 2026-12-27; the 30-minute cache-write price read there on 2026-12-28.
 */
export const PRICES: Readonly<Record<string, Price>> = {
  'gpt-6-luna': { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  'gpt-6.1-terra': { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
};

/** The most one input token can cost: written to the cache, it costs more than plain input. */
export function maxInputPrice(price: Price): number {
  return Math.max(price.input, price.cachedInput, price.cacheWrite);
}

/**
 * Tokens the provider may add around each input item and once per request (role markers,
 * message boundaries, tool framing). Generous on purpose: they only make reservations safer.
 */
/**
 * Live voice is charged on wall-clock seconds, at a fixed worst-case rate (contract §9.1):
 * gpt-live-1.2 costs $0.05 a minute of active voice (the owner trial's plan, checked Dec 26; the
 * trial's real $0.09 fits it). 1,000 micros a second is $0.06 a minute, which also covers the
 * delegated text model's calls. Silence is counted too, so the charge is never below OpenAI's.
 */
export const VOICE_PRICES: Readonly<Record<string, { microsPerSecond: number }>> = {
  'gpt-live-1.2': { microsPerSecond: 1000 },
};

/**
 * Image input (docs/ai/ATTACHMENTS.md §9). OpenAI bills an image as ceil(width/32) × ceil(height/32)
 * patches times a per-model multiplier, at the model's input price, after shrinking it to the
 * model's patch budget (images-vision guide, checked 2026-12-27). gpt-6-luna and gpt-6.1-terra
 * aren't in that table yet. The nearest rows (gpt-5.6-luna and -terra) are 1.2× with at most
 * 2,500 patches, so at most 3,000 tokens an image. The reservation here assumes 2.5× and no patch
 * budget at all: about 3.4 times that, which is still at most $0.001 a 2048 × 2048 page on luna. A
 * model without a row can't read attachments, and a bill above the bound is recorded as an overrun.
 */
export const IMAGE_TOKENS: Readonly<Record<string, { patchMultiplier: number }>> = {
  'gpt-6-luna': { patchMultiplier: 2.5 },
  'gpt-6.1-terra': { patchMultiplier: 2.5 },
};

export const TOKENS_PER_ITEM = 16;
export const TOKENS_PER_REQUEST = 256;

/** The most input tokens one image of this size can count for, framing included. */
export function imageTokenBound(rule: { patchMultiplier: number }, width: number, height: number): number {
  return Math.ceil(Math.ceil(width / 32) * Math.ceil(height / 32) * rule.patchMultiplier) + TOKENS_PER_ITEM;
}

/** UTF-8 length in bytes, without allocating. */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4; // A surrogate pair is one 4-byte character.
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * An upper bound on the input tokens of a request, from the exact JSON body sent to the
 * provider. Byte-level BPE tokenizers never use more than one token per byte of text, and a
 * JSON body has at least as many bytes as the text inside it (keys, quotes and escapes only add
 * bytes), so the body's UTF-8 length plus framing per item can't be exceeded. Half the byte
 * count, as the first draft of the contract said, is NOT a bound: rare characters can take a
 * token per byte. Encrypted reasoning passed back is counted at its (larger) encoded size.
 */
export function inputTokenBound(body: string, itemCount: number): number {
  return utf8Bytes(body) + TOKENS_PER_ITEM * itemCount + TOKENS_PER_REQUEST;
}

/**
 * The most a call can cost: every input token at the highest input price (a cache write), plus
 * the output cap.
 */
export function reservationMicros(price: Price, body: string, itemCount: number, maxOutputTokens: number): number {
  return Math.ceil(inputTokenBound(body, itemCount) * maxInputPrice(price) + maxOutputTokens * price.output);
}

export interface Usage {
  /** All input tokens: read from the cache, written to it, or neither. */
  inputTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  /** All output tokens, reasoning included. */
  outputTokens: number;
  /** For the log only: already counted in outputTokens. */
  reasoningTokens: number;
}

/**
 * What a call cost, from the provider's usage report. Input tokens are each billed at one rate:
 * cached, cache write or plain input. Output includes reasoning tokens.
 */
export function costMicros(price: Price, usage: Pick<Usage, 'inputTokens' | 'cachedTokens' | 'outputTokens'> & { cacheWriteTokens?: number }): number {
  const input = Math.max(0, usage.inputTokens);
  const cached = Math.min(Math.max(0, usage.cachedTokens), input);
  const written = Math.min(Math.max(0, usage.cacheWriteTokens ?? 0), input - cached);
  const fresh = input - cached - written;
  return Math.ceil(fresh * price.input + cached * price.cachedInput + written * price.cacheWrite + Math.max(0, usage.outputTokens) * price.output);
}

/**
 * Reads the provider's usage object; anything missing or malformed means "unknown" (charge in full).
 * A cache-write count that is present but malformed counts every input token as written, the
 * dearest reading; an absent one (OpenAI sends it "when available") counts none.
 */
export function readUsage(raw: unknown): Usage | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as {
    input_tokens?: unknown; output_tokens?: unknown;
    input_tokens_details?: { cached_tokens?: unknown; cache_write_tokens?: unknown };
    output_tokens_details?: { reasoning_tokens?: unknown };
  };
  const whole = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
  const input = whole(u.input_tokens);
  const output = whole(u.output_tokens);
  if (input === null || output === null) return null;
  return {
    inputTokens: input,
    outputTokens: output,
    cachedTokens: whole(u.input_tokens_details?.cached_tokens) ?? 0,
    cacheWriteTokens: u.input_tokens_details?.cache_write_tokens === undefined ? 0 : whole(u.input_tokens_details.cache_write_tokens) ?? input,
    reasoningTokens: whole(u.output_tokens_details?.reasoning_tokens) ?? 0,
  };
}
