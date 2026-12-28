import { describe, expect, it } from 'vitest';
import { PRICES, TOKENS_PER_ITEM, TOKENS_PER_REQUEST, costMicros, inputTokenBound, maxInputPrice, readUsage, reservationMicros, utf8Bytes } from '../src/gateway/cost';

describe('gateway cost', () => {
  it('pins the prices checked on OpenAI’s pricing page (per million tokens; cache writes for 30 minutes)', () => {
    expect(PRICES).toEqual({
      'gpt-6-luna': { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
      'gpt-6.1-terra': { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
    });
    for (const p of Object.values(PRICES)) expect(maxInputPrice(p)).toBe(p.cacheWrite);
  });

  it('counts UTF-8 bytes exactly', () => {
    for (const text of ['', 'lamp', 'café', '¥1,200', '日本語', '🎮 controller', '\u{1F600}\u{1F600}', 'lone \ud800 surrogate']) {
      expect(utf8Bytes(text)).toBe(new TextEncoder().encode(text).length);
    }
  });

  // ChatGPT's server review at ca24fa0, point on the reservation formula: confirmed and fixed.
  it('half the byte count is not an upper bound, one token per byte is', () => {
    // A tokenizer that falls back to single bytes for rare characters uses one token per byte.
    // This is the worst case for any byte-level BPE vocabulary; real text uses far fewer.
    const worstCaseTokens = (text: string) => utf8Bytes(text);
    const rare = '\u{1D4B3}'.repeat(500); // mathematical script letters, 4 bytes each
    const body = JSON.stringify({ input: [{ type: 'message', role: 'user', content: rare }] });
    expect(Math.ceil(utf8Bytes(body) / 2)).toBeLessThan(worstCaseTokens(rare));
    expect(inputTokenBound(body, 1)).toBeGreaterThanOrEqual(worstCaseTokens(rare) + TOKENS_PER_ITEM + TOKENS_PER_REQUEST);
  });

  it('the bound covers escapes, instructions and tool schemas because it measures the whole body', () => {
    const content = 'He said "40 total"\n\\ and left';
    const body = JSON.stringify({ instructions: 'Be brief.', tools: [{ name: 'find_items' }], input: [{ type: 'message', role: 'user', content }] });
    expect(inputTokenBound(body, 1)).toBeGreaterThan(utf8Bytes(content) + utf8Bytes('Be brief.') + utf8Bytes('find_items'));
  });

  it('reserves every input token at the cache-write price plus the whole output cap', () => {
    const body = 'x'.repeat(10_000);
    // (10,000 + 16 × 4 + 256) tokens × $0.125/M + 1,500 × $0.50/M = 1,290 + 750 micros.
    expect(reservationMicros(PRICES['gpt-6-luna'], body, 4, 1_500)).toBe(Math.ceil(10_320 * 0.125 + 750));
    // The largest allowed request (256 KiB) on the cheaper model stays under 3.5 cents.
    expect(reservationMicros(PRICES['gpt-6-luna'], 'x'.repeat(262_144), 80, 1_500)).toBeLessThan(35_000);
  });

  it('a reservation covers the call even if every input token is written to the cache', () => {
    const body = 'x'.repeat(10_000);
    for (const price of Object.values(PRICES)) {
      const bound = inputTokenBound(body, 4);
      const worst = costMicros(price, { inputTokens: bound, cachedTokens: 0, cacheWriteTokens: bound, outputTokens: 1_500 });
      expect(reservationMicros(price, body, 4, 1_500)).toBeGreaterThanOrEqual(worst);
    }
  });

  it('charges cache writes at the cache-write price, inside the input tokens', () => {
    // 2,000 input tokens: 1,000 read from the cache, 600 written to it, 400 neither.
    expect(costMicros(PRICES['gpt-6-luna'], { inputTokens: 2_000, cachedTokens: 1_000, cacheWriteTokens: 600, outputTokens: 300 }))
      .toBe(Math.ceil(400 * 0.1 + 1_000 * 0.01 + 600 * 0.125 + 300 * 0.5));
    // Writes beyond the input tokens left after cache reads aren't charged twice.
    expect(costMicros(PRICES['gpt-6-luna'], { inputTokens: 1_000, cachedTokens: 800, cacheWriteTokens: 900, outputTokens: 0 }))
      .toBe(Math.ceil(800 * 0.01 + 200 * 0.125));
    // No cache-write field: as before.
    expect(costMicros(PRICES['gpt-6-luna'], { inputTokens: 2_000, cachedTokens: 1_500, outputTokens: 300 })).toBe(Math.ceil(500 * 0.1 + 1_500 * 0.01 + 300 * 0.5));
  });

  it('charges cached input at the cached price and reasoning as output', () => {
    expect(costMicros(PRICES['gpt-6-luna'], { inputTokens: 2_000, cachedTokens: 1_500, outputTokens: 300 })).toBe(Math.ceil(500 * 0.1 + 1_500 * 0.01 + 300 * 0.5));
    // Cached tokens can never exceed input tokens.
    expect(costMicros(PRICES['gpt-6.1-terra'], { inputTokens: 100, cachedTokens: 900, outputTokens: 0 })).toBe(5);
  });

  it('reads the provider’s usage and treats anything malformed as unknown', () => {
    expect(readUsage({ input_tokens: 10, output_tokens: 5, input_tokens_details: { cached_tokens: 4, cache_write_tokens: 2 }, output_tokens_details: { reasoning_tokens: 3 } }))
      .toEqual({ inputTokens: 10, outputTokens: 5, cachedTokens: 4, cacheWriteTokens: 2, reasoningTokens: 3 });
    expect(readUsage({ input_tokens: 10, output_tokens: 5 })).toEqual({ inputTokens: 10, outputTokens: 5, cachedTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 });
    // A malformed cache-write count is read as every input token written: the dearest reading.
    for (const bad of [-2, 1.5, '3', null]) {
      expect(readUsage({ input_tokens: 10, output_tokens: 5, input_tokens_details: { cache_write_tokens: bad } })).toMatchObject({ cacheWriteTokens: 10 });
    }
    for (const bad of [null, {}, { input_tokens: -1, output_tokens: 5 }, { input_tokens: 1.5, output_tokens: 5 }, { input_tokens: '10', output_tokens: 5 }]) {
      expect(readUsage(bad)).toBeNull();
    }
  });
});
