import { describe, expect, it } from 'vitest';
import { PRICES, TOKENS_PER_ITEM, TOKENS_PER_REQUEST, costMicros, inputTokenBound, readUsage, reservationMicros, utf8Bytes } from '../src/gateway/cost';

describe('gateway cost', () => {
  it('pins the prices Cowork checked on 2026-12-27 (per million tokens)', () => {
    expect(PRICES).toEqual({
      'gpt-6-luna': { input: 0.1, cachedInput: 0.01, output: 0.5 },
      'gpt-6.1-terra': { input: 1, cachedInput: 0.05, output: 5 },
    });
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

  it('reserves every input token at the full price plus the whole output cap', () => {
    const body = 'x'.repeat(10_000);
    // (10,000 + 16 × 4 + 256) tokens × $0.10/M + 1,500 × $0.50/M = 1,032 + 750 micros.
    expect(reservationMicros(PRICES['gpt-6-luna'], body, 4, 1_500)).toBe(Math.ceil(10_320 * 0.1 + 750));
    // The largest allowed request (256 KiB) on the cheaper model stays under 3 cents.
    expect(reservationMicros(PRICES['gpt-6-luna'], 'x'.repeat(262_144), 80, 1_500)).toBeLessThan(30_000);
  });

  it('charges cached input at the cached price and reasoning as output', () => {
    expect(costMicros(PRICES['gpt-6-luna'], { inputTokens: 2_000, cachedTokens: 1_500, outputTokens: 300 })).toBe(Math.ceil(500 * 0.1 + 1_500 * 0.01 + 300 * 0.5));
    // Cached tokens can never exceed input tokens.
    expect(costMicros(PRICES['gpt-6.1-terra'], { inputTokens: 100, cachedTokens: 900, outputTokens: 0 })).toBe(5);
  });

  it('reads the provider’s usage and treats anything malformed as unknown', () => {
    expect(readUsage({ input_tokens: 10, output_tokens: 5, input_tokens_details: { cached_tokens: 4 }, output_tokens_details: { reasoning_tokens: 3 } })).toEqual({ inputTokens: 10, outputTokens: 5, cachedTokens: 4 });
    expect(readUsage({ input_tokens: 10, output_tokens: 5 })).toEqual({ inputTokens: 10, outputTokens: 5, cachedTokens: 0 });
    for (const bad of [null, {}, { input_tokens: -1, output_tokens: 5 }, { input_tokens: 1.5, output_tokens: 5 }, { input_tokens: '10', output_tokens: 5 }]) {
      expect(readUsage(bad)).toBeNull();
    }
  });
});
