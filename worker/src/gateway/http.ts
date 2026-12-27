// Responses and request bodies shared by the gateway's routes. Messages are plain English and safe to show.

export const MESSAGES: Record<string, string> = {
  not_signed_in: 'Sign in to use StockPilot’s AI.',
  not_allowed: 'AI isn’t turned on for your account.',
  consent_required: 'Please read and accept how StockPilot’s AI uses your messages first.',
  origin_not_allowed: 'This request came from somewhere StockPilot doesn’t accept.',
  real_records_not_allowed: 'AI can only use demo or practice records for now.',
  invalid_request: 'StockPilot couldn’t read that request. Please try again.',
  request_too_large: 'This conversation is too long. Start a new chat.',
  tool_rounds_exceeded: 'That took too many steps. Try asking in a simpler way.',
  rate_limited: 'You’re sending messages quickly. Wait a moment and try again.',
  daily_allowance_used: 'You’ve used today’s AI allowance. It resets tomorrow.',
  monthly_allowance_used: 'You’ve used this month’s AI allowance.',
  voice_allowance_used: 'You’ve used your voice minutes for now.',
  paused: 'AI is paused for now. Everything else in StockPilot still works.',
  budget_exhausted: 'AI is unavailable for the rest of the period. Everything else still works.',
  not_configured: 'AI isn’t available yet. Everything else in StockPilot still works.',
  ai_error: 'The AI service had a problem. Nothing was saved. Try again.',
  provider_spend_cap: 'The AI service is unavailable for now. Nothing was saved.',
  ai_timeout: 'The AI took too long to answer. Nothing was saved. Try again.',
  not_found: 'Not found.',
  voice_busy: 'A voice call is already on in another tab or device.',
  too_early: 'It’s too early to add more time to this call.',
  call_too_long: 'This call has reached its time limit.',
  voice_off: 'Voice is unavailable for now. Chat still works.',
  unsupported_media: 'StockPilot can read JPEG, PNG and WebP images only.',
  too_large: 'This file is too large to read.',
  too_many_pages: 'That’s more pages than StockPilot reads at once.',
  document_allowance_used: 'You’ve read today’s documents. It resets tomorrow.',
};

const STATUS: Record<string, number> = {
  not_signed_in: 401, not_allowed: 403, consent_required: 403, origin_not_allowed: 403, real_records_not_allowed: 409,
  invalid_request: 400, request_too_large: 413, tool_rounds_exceeded: 422, rate_limited: 429, daily_allowance_used: 429,
  monthly_allowance_used: 429, voice_allowance_used: 429, paused: 503, budget_exhausted: 503, not_configured: 503,
  ai_error: 502, provider_spend_cap: 502, ai_timeout: 504, not_found: 404,
  voice_busy: 409, too_early: 409, call_too_long: 409, voice_off: 503,
  unsupported_media: 415, too_large: 413, too_many_pages: 422, document_allowance_used: 429,
};

export const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
}

export function failure(code: string, extra: { retryAfterSeconds?: number; detail?: string } = {}): Response {
  const response = json(STATUS[code] ?? 400, { error: { code, message: MESSAGES[code] ?? MESSAGES.invalid_request, ...extra } });
  if (extra.retryAfterSeconds) response.headers.set('Retry-After', String(extra.retryAfterSeconds));
  return response;
}

/** A request's (or a provider response's) body as text, or null when it is larger than maxBytes. */
export async function readBody(request: Pick<Request, 'headers' | 'body'>, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}
