// Allowances and budgets for the AI gateway (contract §8), keyed by the verified person.
//
// Same design as the scanner's ledger (../ledgerCore.ts): one Durable Object on SQLite, every
// method synchronous, so each check-and-update is atomic. Before an AI call the most it can cost
// is reserved against the person's daily and monthly allowance and the total daily and monthly
// budget; afterwards the real cost replaces the reservation. Voice also reserves seconds.
// Nothing here stores content or a plain email: people are an HMAC key plus a masked label.

import { dayKey, monthKey, type SqlLike } from '../ledgerCore';

export interface GatewayLimits {
  personDayMicros: number;
  personMonthMicros: number;
  /** New questions a minute (a chat turn's first request, or a voice call's start). */
  personTurnsPerMinute: number;
  /** Every request a minute, tool rounds included: a ceiling against a page that loops. */
  personRequestsPerMinute: number;
  totalDayMicros: number;
  totalMonthMicros: number;
  voiceDaySeconds: number;
  voiceMonthSeconds: number;
  /** Documents and item photos read a day, per person (ATTACHMENTS.md §3). */
  documentsPerDay: number;
}

export type Feature = 'chat' | 'voice' | 'attachment';

export type BeginError = 'paused' | 'rate_limited' | 'budget_exhausted' | 'daily_allowance_used' | 'monthly_allowance_used' | 'voice_allowance_used' | 'document_allowance_used';

export type BeginResult =
  | { ok: true; reservationId: string; reservedMicros: number; reservedSeconds: number }
  | { ok: false; error: BeginError; retryAfterSeconds?: number };

export interface FinishResult {
  chargedMicros: number;
  overrunMicros: number;
  chargedSeconds: number;
}

export interface Allowance {
  day: { usedMicros: number; limitMicros: number; resetsAt: string };
  month: { usedMicros: number; limitMicros: number; resetsAt: string };
  voiceSeconds: { day: { used: number; limit: number }; month: { used: number; limit: number } };
  documents: { day: { used: number; limit: number } };
}

export interface PauseState {
  paused: boolean;
  reason: string | null;
  since: number | null;
}

/** The server's cutoff runs this long after a voice block ends. */
export const CALL_GRACE_MS = 5_000;
/** A renewal earlier than this before the block ends is refused, so a page can't stock up. */
export const RENEW_WINDOW_MS = 30_000;
/** Attempts to confirm a close before voice is switched off for everyone. */
export const CLOSE_ATTEMPTS = 6;
export const CLOSE_RETRY_MS = 10_000;

export type CloseOutcome = 'closed' | 'gone' | 'unknown' | 'not_created' | 'charge_all';
export type CallError = BeginError | 'voice_busy' | 'not_found' | 'too_early' | 'call_too_long' | 'voice_off';
export interface CallBlock {
  callId: string;
  endsAt: number;
  blockSeconds: number;
  remaining: { daySeconds: number; monthSeconds: number };
}
export type CallResult = ({ ok: true } & CallBlock) | { ok: false; error: CallError; retryAfterSeconds?: number };
export interface CallRow {
  callId: string;
  userKey: string;
  reservationId: string;
  startedAt: number;
  endsAt: number;
  maxEnd: number;
  upstreamId: string | null;
  attempts: number;
}

/** A reservation not settled in this time (the Worker died mid-call) is charged in full. */
export const RESERVATION_TTL_MS = 10 * 60 * 1000;

const TOTAL = '*';
const dayPeriod = (now: number) => 'd:' + dayKey(now);
const monthPeriod = (now: number) => 'm:' + monthKey(now);

export function nextUtcDay(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
export function nextUtcMonth(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}
const secondsUntil = (t: number, now: number) => Math.max(1, Math.ceil((t - now) / 1000));

interface Row extends Record<string, unknown> {}

export class GatewayLedgerCore {
  constructor(private sql: SqlLike) {
    for (const statement of [
      `CREATE TABLE IF NOT EXISTS gw_people (user_key TEXT PRIMARY KEY, label TEXT NOT NULL, first_seen INTEGER NOT NULL,
         consent_version TEXT, consent_at INTEGER)`,
      `CREATE TABLE IF NOT EXISTS gw_spend (period TEXT NOT NULL, user_key TEXT NOT NULL, spent INTEGER NOT NULL DEFAULT 0,
         reserved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (period, user_key))`,
      `CREATE TABLE IF NOT EXISTS gw_voice (period TEXT NOT NULL, user_key TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
         reserved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (period, user_key))`,
      `CREATE TABLE IF NOT EXISTS gw_minute (user_key TEXT NOT NULL, minute INTEGER NOT NULL, requests INTEGER NOT NULL,
         turns INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_key, minute))`,
      `CREATE TABLE IF NOT EXISTS gw_reservations (id TEXT PRIMARY KEY, user_key TEXT NOT NULL, feature TEXT NOT NULL,
         created_at INTEGER NOT NULL)`,
      // A reservation is held in the day and month it was made; a voice call extended past
      // midnight UTC holds its later blocks in the new day (and month).
      `CREATE TABLE IF NOT EXISTS gw_parts (reservation_id TEXT NOT NULL, seq INTEGER NOT NULL, day TEXT NOT NULL,
         month TEXT NOT NULL, micros INTEGER NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (reservation_id, seq))`,
      `CREATE TABLE IF NOT EXISTS gw_usage (day TEXT NOT NULL, user_key TEXT NOT NULL, feature TEXT NOT NULL,
         requests INTEGER NOT NULL, charged INTEGER NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (day, user_key, feature))`,
      `CREATE TABLE IF NOT EXISTS gw_overruns (month TEXT PRIMARY KEY, count INTEGER NOT NULL, excess INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS gw_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
      // Live voice calls (contract §9): one per person at a time. upstream_id is OpenAI's session ID,
      // never sent to a browser. A call is due for the cutoff at ends_at + CALL_GRACE_MS, at max_end,
      // or, after an unconfirmed close, at retry_at.
      `CREATE TABLE IF NOT EXISTS gw_calls (call_id TEXT PRIMARY KEY, user_key TEXT NOT NULL UNIQUE, reservation_id TEXT NOT NULL,
         started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, max_end INTEGER NOT NULL, upstream_id TEXT,
         closing INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER)`,
    ]) this.sql.exec(statement);
  }

  private rows<T extends Row>(query: string, ...bindings: (string | number | null)[]): T[] {
    return this.sql.exec(query, ...bindings).toArray() as T[];
  }

  private money(period: string, userKey: string): { spent: number; reserved: number } {
    const r = this.rows<{ spent: number; reserved: number }>('SELECT spent, reserved FROM gw_spend WHERE period = ? AND user_key = ?', period, userKey)[0];
    return { spent: r?.spent ?? 0, reserved: r?.reserved ?? 0 };
  }

  private voice(period: string, userKey: string): { used: number; reserved: number } {
    const r = this.rows<{ used: number; reserved: number }>('SELECT used, reserved FROM gw_voice WHERE period = ? AND user_key = ?', period, userKey)[0];
    return { used: r?.used ?? 0, reserved: r?.reserved ?? 0 };
  }

  private addMoney(periods: string[], userKey: string, spent: number, reserved: number) {
    for (const period of periods) {
      for (const key of [userKey, TOTAL]) {
        this.sql.exec(
          `INSERT INTO gw_spend (period, user_key, spent, reserved) VALUES (?, ?, ?, ?)
           ON CONFLICT (period, user_key) DO UPDATE SET spent = spent + ?, reserved = reserved + ?`,
          period, key, spent, reserved, spent, reserved,
        );
      }
    }
  }

  private addVoice(periods: string[], userKey: string, used: number, reserved: number) {
    for (const period of periods) {
      this.sql.exec(
        `INSERT INTO gw_voice (period, user_key, used, reserved) VALUES (?, ?, ?, ?)
         ON CONFLICT (period, user_key) DO UPDATE SET used = used + ?, reserved = reserved + ?`,
        period, userKey, used, reserved, used, reserved,
      );
    }
  }

  private notePerson(userKey: string, label: string, now: number) {
    this.sql.exec(
      `INSERT INTO gw_people (user_key, label, first_seen) VALUES (?, ?, ?)
       ON CONFLICT (user_key) DO UPDATE SET label = ?`,
      userKey, label, now, label,
    );
  }

  /** Charges reservations whose call never reported back, in full, and drops old minute counters. */
  private housekeeping(now: number) {
    // A running voice call is settled by its own cutoff, never here.
    for (const r of this.rows<{ id: string }>('SELECT id FROM gw_reservations WHERE created_at < ? AND id NOT IN (SELECT reservation_id FROM gw_calls)', now - RESERVATION_TTL_MS)) {
      this.finish({ reservationId: r.id, actualMicros: Number.NaN, usedSeconds: Number.NaN, now });
    }
    this.sql.exec('DELETE FROM gw_minute WHERE minute < ?', Math.floor(now / 60_000) - 5);
    // Daily rows are only needed for a while; months stay for the owner's history.
    const old = dayKey(now - 400 * 86_400_000);
    this.sql.exec("DELETE FROM gw_spend WHERE period LIKE 'd:%' AND period < ?", 'd:' + old);
    this.sql.exec("DELETE FROM gw_voice WHERE period LIKE 'd:%' AND period < ?", 'd:' + old);
  }

  pauseState(): PauseState {
    const row = this.rows<{ value: string; updated_at: number }>("SELECT value, updated_at FROM gw_settings WHERE key = 'paused'")[0];
    return row ? { paused: true, reason: row.value || null, since: row.updated_at } : { paused: false, reason: null, since: null };
  }

  pause(reason: string, now: number): PauseState {
    this.sql.exec(
      `INSERT INTO gw_settings (key, value, updated_at) VALUES ('paused', ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = ?, updated_at = ?`,
      reason, now, reason, now,
    );
    return this.pauseState();
  }

  resume(): PauseState {
    this.sql.exec("DELETE FROM gw_settings WHERE key IN ('paused', 'voice_off')");
    return this.pauseState();
  }

  /**
   * Reserves the most a call can cost (and, for voice, a block of seconds). Refuses without
   * reserving anything if the owner paused AI, the person is going too fast, or the reservation
   * doesn't fit in what's left of any allowance or budget. `newTurn: false` is only for a request
   * that answers tool calls the server signed (a later round of the same question): it counts
   * towards the raw request ceiling but not towards the questions a minute.
   */
  begin(args: { userKey: string; label: string; reservationId: string; feature: Feature; estimateMicros: number; seconds?: number; newTurn?: boolean; limits: GatewayLimits; now: number }): BeginResult {
    const { userKey, limits, now } = args;
    this.housekeeping(now);
    if (this.pauseState().paused) return { ok: false, error: 'paused' };

    const minute = Math.floor(now / 60_000);
    const newTurn = args.newTurn !== false;
    const recent = this.rows<{ requests: number; turns: number }>('SELECT requests, turns FROM gw_minute WHERE user_key = ? AND minute = ?', userKey, minute)[0] ?? { requests: 0, turns: 0 };
    const nextMinute = { ok: false as const, error: 'rate_limited' as const, retryAfterSeconds: 60 - Math.floor((now % 60_000) / 1000) };
    if (recent.requests >= limits.personRequestsPerMinute) return nextMinute;
    if (newTurn && recent.turns >= limits.personTurnsPerMinute) return nextMinute;

    const reserve = Math.max(0, Math.ceil(args.estimateMicros));
    const seconds = Math.max(0, Math.ceil(args.seconds ?? 0));
    const day = dayPeriod(now);
    const month = monthPeriod(now);
    const fits = (m: { spent: number; reserved: number }, limit: number) => m.spent + m.reserved + reserve <= limit;

    if (!fits(this.money(month, TOTAL), limits.totalMonthMicros)) return { ok: false, error: 'budget_exhausted', retryAfterSeconds: secondsUntil(nextUtcMonth(now), now) };
    if (!fits(this.money(day, TOTAL), limits.totalDayMicros)) return { ok: false, error: 'budget_exhausted', retryAfterSeconds: secondsUntil(nextUtcDay(now), now) };
    if (!fits(this.money(month, userKey), limits.personMonthMicros)) return { ok: false, error: 'monthly_allowance_used', retryAfterSeconds: secondsUntil(nextUtcMonth(now), now) };
    if (!fits(this.money(day, userKey), limits.personDayMicros)) return { ok: false, error: 'daily_allowance_used', retryAfterSeconds: secondsUntil(nextUtcDay(now), now) };
    if (args.feature === 'attachment' && this.documentsToday(userKey, now) >= limits.documentsPerDay) {
      return { ok: false, error: 'document_allowance_used', retryAfterSeconds: secondsUntil(nextUtcDay(now), now) };
    }
    if (seconds > 0) {
      const vm = this.voice(month, userKey);
      const vd = this.voice(day, userKey);
      if (vm.used + vm.reserved + seconds > limits.voiceMonthSeconds) return { ok: false, error: 'voice_allowance_used', retryAfterSeconds: secondsUntil(nextUtcMonth(now), now) };
      if (vd.used + vd.reserved + seconds > limits.voiceDaySeconds) return { ok: false, error: 'voice_allowance_used', retryAfterSeconds: secondsUntil(nextUtcDay(now), now) };
    }

    this.notePerson(userKey, args.label, now);
    this.sql.exec(
      `INSERT INTO gw_minute (user_key, minute, requests, turns) VALUES (?, ?, 1, ?)
       ON CONFLICT (user_key, minute) DO UPDATE SET requests = requests + 1, turns = turns + excluded.turns`,
      userKey, minute, newTurn ? 1 : 0,
    );
    this.addMoney([day, month], userKey, 0, reserve);
    if (seconds > 0) this.addVoice([day, month], userKey, 0, seconds);
    this.sql.exec('INSERT INTO gw_reservations (id, user_key, feature, created_at) VALUES (?, ?, ?, ?)', args.reservationId, userKey, args.feature, now);
    this.sql.exec('INSERT INTO gw_parts (reservation_id, seq, day, month, micros, seconds) VALUES (?, 0, ?, ?, ?, ?)', args.reservationId, day, month, reserve, seconds);
    return { ok: true, reservationId: args.reservationId, reservedMicros: reserve, reservedSeconds: seconds };
  }

  /**
   * Replaces a reservation with what the call really cost. A cost the provider didn't report
   * (NaN) is charged at the full reservation, so a lost answer never undercharges; likewise a
   * voice duration that is missing or unknown is charged as every reserved second (pass 0 only
   * for a call confirmed unused). A cost above the reservation is charged in full and recorded
   * as an overrun for the owner's report. Across parts, cost and seconds fill the earlier parts
   * first, and anything beyond the reservation lands in the latest part.
   */
  finish(args: { reservationId: string; actualMicros: number; usedSeconds?: number; now: number }): FinishResult {
    const r = this.rows<{ user_key: string; feature: string }>('SELECT user_key, feature FROM gw_reservations WHERE id = ?', args.reservationId)[0];
    if (!r) return { chargedMicros: 0, overrunMicros: 0, chargedSeconds: 0 };
    const parts = this.rows<{ day: string; month: string; micros: number; seconds: number }>(
      'SELECT day, month, micros, seconds FROM gw_parts WHERE reservation_id = ? ORDER BY seq', args.reservationId,
    );
    const reservedMicros = parts.reduce((sum, p) => sum + p.micros, 0);
    const reservedSeconds = parts.reduce((sum, p) => sum + p.seconds, 0);
    const charged = Number.isFinite(args.actualMicros) ? Math.max(0, Math.ceil(args.actualMicros)) : reservedMicros;
    const used = args.usedSeconds !== undefined && Number.isFinite(args.usedSeconds) ? Math.max(0, Math.ceil(args.usedSeconds)) : reservedSeconds;
    let moneyLeft = charged;
    let secondsLeft = used;
    parts.forEach((p, i) => {
      const last = i === parts.length - 1;
      const m = last ? moneyLeft : Math.min(p.micros, moneyLeft);
      const sec = last ? secondsLeft : Math.min(p.seconds, secondsLeft);
      moneyLeft -= m;
      secondsLeft -= sec;
      this.addMoney([p.day, p.month], r.user_key, m, -p.micros);
      if (p.seconds > 0 || sec > 0) this.addVoice([p.day, p.month], r.user_key, sec, -p.seconds);
      this.sql.exec(
        `INSERT INTO gw_usage (day, user_key, feature, requests, charged, seconds) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (day, user_key, feature) DO UPDATE SET requests = requests + ?, charged = charged + ?, seconds = seconds + ?`,
        p.day.slice(2), r.user_key, r.feature, i === 0 ? 1 : 0, m, sec, i === 0 ? 1 : 0, m, sec,
      );
    });
    const overrun = Math.max(0, charged - reservedMicros);
    if (overrun > 0) {
      this.sql.exec(
        `INSERT INTO gw_overruns (month, count, excess) VALUES (?, 1, ?)
         ON CONFLICT (month) DO UPDATE SET count = count + 1, excess = excess + ?`,
        parts[parts.length - 1].month.slice(2), overrun, overrun,
      );
    }
    this.sql.exec('DELETE FROM gw_parts WHERE reservation_id = ?', args.reservationId);
    this.sql.exec('DELETE FROM gw_reservations WHERE id = ?', args.reservationId);
    return { chargedMicros: charged, overrunMicros: overrun, chargedSeconds: used };
  }

  /**
   * Extends a running voice reservation by more seconds (and their cost), if allowances allow.
   * The extension is checked against, and held in, the day and month it is made in.
   */
  extendVoice(args: { reservationId: string; seconds: number; estimateMicros: number; limits: GatewayLimits; now: number }): BeginResult {
    const { limits, now } = args;
    if (this.pauseState().paused) return { ok: false, error: 'paused' };
    const r = this.rows<{ user_key: string }>('SELECT user_key FROM gw_reservations WHERE id = ?', args.reservationId)[0];
    if (!r) return { ok: false, error: 'budget_exhausted' };
    const extra = Math.max(0, Math.ceil(args.estimateMicros));
    const seconds = Math.max(0, Math.ceil(args.seconds));
    const day = dayPeriod(now);
    const month = monthPeriod(now);
    const fits = (m: { spent: number; reserved: number }, limit: number) => m.spent + m.reserved + extra <= limit;
    if (!fits(this.money(month, TOTAL), limits.totalMonthMicros) || !fits(this.money(day, TOTAL), limits.totalDayMicros)) return { ok: false, error: 'budget_exhausted' };
    if (!fits(this.money(month, r.user_key), limits.personMonthMicros)) return { ok: false, error: 'monthly_allowance_used' };
    if (!fits(this.money(day, r.user_key), limits.personDayMicros)) return { ok: false, error: 'daily_allowance_used' };
    const vm = this.voice(month, r.user_key);
    const vd = this.voice(day, r.user_key);
    if (vm.used + vm.reserved + seconds > limits.voiceMonthSeconds || vd.used + vd.reserved + seconds > limits.voiceDaySeconds) return { ok: false, error: 'voice_allowance_used' };
    this.addMoney([day, month], r.user_key, 0, extra);
    this.addVoice([day, month], r.user_key, 0, seconds);
    const last = this.rows<{ seq: number; day: string }>('SELECT seq, day FROM gw_parts WHERE reservation_id = ? ORDER BY seq DESC LIMIT 1', args.reservationId)[0];
    if (last.day === day) {
      this.sql.exec('UPDATE gw_parts SET micros = micros + ?, seconds = seconds + ? WHERE reservation_id = ? AND seq = ?', extra, seconds, args.reservationId, last.seq);
    } else {
      this.sql.exec('INSERT INTO gw_parts (reservation_id, seq, day, month, micros, seconds) VALUES (?, ?, ?, ?, ?, ?)', args.reservationId, last.seq + 1, day, month, extra, seconds);
    }
    // Extending also restarts the reservation's clock, so a long call isn't charged as abandoned.
    this.sql.exec('UPDATE gw_reservations SET created_at = ? WHERE id = ?', now, args.reservationId);
    const total = this.rows<{ micros: number; seconds: number }>('SELECT SUM(micros) AS micros, SUM(seconds) AS seconds FROM gw_parts WHERE reservation_id = ?', args.reservationId)[0];
    return { ok: true, reservationId: args.reservationId, reservedMicros: total.micros, reservedSeconds: total.seconds };
  }

  // ── Live voice calls (contract §9) ──────────────────────────────────────────────────────────

  /** Voice switched off for everyone after a close couldn't be confirmed (cleared by resume). */
  voiceOff(): string | null {
    return this.rows<{ value: string }>("SELECT value FROM gw_settings WHERE key = 'voice_off'")[0]?.value ?? null;
  }

  private remaining(userKey: string, limits: GatewayLimits, now: number) {
    const vd = this.voice(dayPeriod(now), userKey);
    const vm = this.voice(monthPeriod(now), userKey);
    return { daySeconds: Math.max(0, limits.voiceDaySeconds - vd.used - vd.reserved), monthSeconds: Math.max(0, limits.voiceMonthSeconds - vm.used - vm.reserved) };
  }

  private call(where: string, ...args: (string | number | null)[]): CallRow | null {
    const r = this.rows<{ call_id: string; user_key: string; reservation_id: string; started_at: number; ends_at: number; max_end: number; upstream_id: string | null; attempts: number }>(
      'SELECT call_id, user_key, reservation_id, started_at, ends_at, max_end, upstream_id, attempts FROM gw_calls WHERE ' + where, ...args,
    )[0];
    return r ? { callId: r.call_id, userKey: r.user_key, reservationId: r.reservation_id, startedAt: r.started_at, endsAt: r.ends_at, maxEnd: r.max_end, upstreamId: r.upstream_id, attempts: r.attempts } : null;
  }

  /**
   * Reserves a call's first block and claims the person's one call, before OpenAI is asked. The
   * call is counted from now (before the provider answers), so its time is never undercounted.
   */
  startCall(args: { callId: string; userKey: string; label: string; reservationId: string; blockSeconds: number; estimateMicros: number; maxCallSeconds: number; limits: GatewayLimits; now: number }): CallResult {
    const { userKey, now } = args;
    if (this.voiceOff()) return { ok: false, error: 'voice_off' };
    const other = this.call('user_key = ?', userKey);
    // Until the other call's block ends (it may be renewed, and the page then asks again).
    if (other) return { ok: false, error: 'voice_busy', retryAfterSeconds: Math.max(1, Math.ceil((other.endsAt + CALL_GRACE_MS - now) / 1000)) };
    const begun = this.begin({ userKey, label: args.label, reservationId: args.reservationId, feature: 'voice', estimateMicros: args.estimateMicros, seconds: args.blockSeconds, newTurn: true, limits: args.limits, now });
    if (!begun.ok) return begun;
    const endsAt = now + args.blockSeconds * 1000;
    this.sql.exec('INSERT INTO gw_calls (call_id, user_key, reservation_id, started_at, ends_at, max_end) VALUES (?, ?, ?, ?, ?, ?)',
      args.callId, userKey, args.reservationId, now, endsAt, now + args.maxCallSeconds * 1000);
    return { ok: true, callId: args.callId, endsAt, blockSeconds: args.blockSeconds, remaining: this.remaining(userKey, args.limits, now) };
  }

  /**
   * Records OpenAI's session ID as soon as it exists, so the call can always be closed. 'live': the
   * page may connect. 'closing': a close or the owner's pause came while OpenAI was creating it, so
   * the caller must close it now. 'gone': already settled (the caller still closes it upstream).
   */
  armCall(callId: string, upstreamId: string): 'live' | 'closing' | 'gone' {
    this.sql.exec('UPDATE gw_calls SET upstream_id = ? WHERE call_id = ?', upstreamId, callId);
    const r = this.rows<{ closing: number }>('SELECT closing FROM gw_calls WHERE call_id = ?', callId)[0];
    return !r ? 'gone' : r.closing ? 'closing' : 'live';
  }

  /** Reserves the next block of a live call, if it is due for renewal and allowances allow. */
  renewCall(args: { callId: string; userKey: string; blockSeconds: number; estimateMicros: number; limits: GatewayLimits; now: number }): CallResult {
    const { now } = args;
    const c = this.call('call_id = ? AND user_key = ? AND closing = 0 AND upstream_id IS NOT NULL', args.callId, args.userKey);
    if (!c || now > c.endsAt + CALL_GRACE_MS) return { ok: false, error: 'not_found' };
    if (this.voiceOff()) return { ok: false, error: 'voice_off' };
    if (c.endsAt - now > RENEW_WINDOW_MS) return { ok: false, error: 'too_early', retryAfterSeconds: Math.ceil((c.endsAt - now - RENEW_WINDOW_MS) / 1000) };
    const endsAt = Math.min(c.endsAt + args.blockSeconds * 1000, c.maxEnd);
    if (endsAt <= c.endsAt) return { ok: false, error: 'call_too_long' };
    const seconds = Math.ceil((endsAt - c.endsAt) / 1000);
    const extended = this.extendVoice({ reservationId: c.reservationId, seconds, estimateMicros: (args.estimateMicros * seconds) / args.blockSeconds, limits: args.limits, now });
    if (!extended.ok) return extended;
    this.sql.exec('UPDATE gw_calls SET ends_at = ? WHERE call_id = ?', endsAt, c.callId);
    return { ok: true, callId: c.callId, endsAt, blockSeconds: seconds, remaining: this.remaining(args.userKey, args.limits, now) };
  }

  /** The person's call (by ID, or whichever is running) for closing; marks it as closing. */
  claimClose(userKey: string, callId: string | null): CallRow | null {
    const c = callId ? this.call('call_id = ? AND user_key = ?', callId, userKey) : this.call('user_key = ?', userKey);
    if (c) this.sql.exec('UPDATE gw_calls SET closing = 1 WHERE call_id = ?', c.callId);
    return c;
  }

  /** Calls the cutoff must close now: block over, call too long, or a close to retry. */
  dueCalls(now: number): CallRow[] {
    const ids = this.rows<{ call_id: string }>(
      `SELECT call_id FROM gw_calls WHERE (retry_at IS NOT NULL AND retry_at <= ?)
          OR (retry_at IS NULL AND (ends_at + ? <= ? OR max_end <= ?))`, now, CALL_GRACE_MS, now, now,
    );
    return ids.map((r) => this.call('call_id = ?', r.call_id)!).filter(Boolean);
  }

  /** Every running call (the owner's pause closes them all). */
  activeCalls(): CallRow[] {
    return this.rows<{ call_id: string }>('SELECT call_id FROM gw_calls').map((r) => this.call('call_id = ?', r.call_id)!);
  }

  /** When the cutoff must next run, or null with no call running. */
  nextCallDeadline(): number | null {
    const r = this.rows<{ at: number | null }>(
      'SELECT MIN(CASE WHEN retry_at IS NOT NULL THEN retry_at ELSE MIN(ends_at + ?, max_end) END) AS at FROM gw_calls', CALL_GRACE_MS,
    )[0];
    return r?.at ?? null;
  }

  /**
   * Ends a call and settles it, by how the close went (contract §9.4):
   * - `closed` (OpenAI confirmed) or `gone` (OpenAI says the session no longer exists): charged
   *   for the seconds from the start to `endedAt`, at the fixed rate;
   * - `not_created`: OpenAI refused to create it; charged for the seconds until `endedAt`;
   * - `charge_all`: whether OpenAI created it is unknown and there is no ID to close it with:
   *   every reserved second is charged;
   * - `unknown`: retried; after the last attempt every reserved second is charged and voice is
   *   switched off for everyone until the owner resumes.
   */
  endCall(args: { callId: string; outcome: CloseOutcome; endedAt: number; microsPerSecond: number; now: number }): { ended: boolean; usedSeconds: number; chargedMicros: number; voiceOff: boolean } {
    const c = this.call('call_id = ?', args.callId);
    if (!c) return { ended: false, usedSeconds: 0, chargedMicros: 0, voiceOff: this.voiceOff() !== null };
    if (args.outcome === 'unknown' && c.attempts + 1 < CLOSE_ATTEMPTS) {
      this.sql.exec('UPDATE gw_calls SET closing = 1, attempts = attempts + 1, retry_at = ? WHERE call_id = ?', args.now + CLOSE_RETRY_MS, c.callId);
      return { ended: false, usedSeconds: 0, chargedMicros: 0, voiceOff: false };
    }
    let result: FinishResult;
    if (args.outcome === 'unknown' || args.outcome === 'charge_all') {
      result = this.finish({ reservationId: c.reservationId, actualMicros: Number.NaN, usedSeconds: Number.NaN, now: args.now });
      if (args.outcome === 'unknown') {
        this.sql.exec(
          `INSERT INTO gw_settings (key, value, updated_at) VALUES ('voice_off', 'close_unconfirmed', ?)
           ON CONFLICT (key) DO UPDATE SET value = 'close_unconfirmed', updated_at = ?`, args.now, args.now,
        );
      }
    } else {
      const used = Math.max(0, Math.ceil((args.endedAt - c.startedAt) / 1000));
      result = this.finish({ reservationId: c.reservationId, actualMicros: used * args.microsPerSecond, usedSeconds: used, now: args.now });
    }
    this.sql.exec('DELETE FROM gw_calls WHERE call_id = ?', c.callId);
    return { ended: true, usedSeconds: result.chargedSeconds, chargedMicros: result.chargedMicros, voiceOff: this.voiceOff() !== null };
  }

  setConsent(userKey: string, label: string, version: string, now: number) {
    this.notePerson(userKey, label, now);
    this.sql.exec('UPDATE gw_people SET consent_version = ?, consent_at = ? WHERE user_key = ?', version, now, userKey);
  }

  withdrawConsent(userKey: string) {
    this.sql.exec('UPDATE gw_people SET consent_version = NULL, consent_at = NULL WHERE user_key = ?', userKey);
  }

  consentOf(userKey: string): string | null {
    return this.rows<{ consent_version: string | null }>('SELECT consent_version FROM gw_people WHERE user_key = ?', userKey)[0]?.consent_version ?? null;
  }

  /** What the person has used and has left (reserved counts as used until it settles). */
  allowance(userKey: string, limits: GatewayLimits, now: number): Allowance {
    const day = this.money(dayPeriod(now), userKey);
    const month = this.money(monthPeriod(now), userKey);
    const vd = this.voice(dayPeriod(now), userKey);
    const vm = this.voice(monthPeriod(now), userKey);
    return {
      day: { usedMicros: day.spent + day.reserved, limitMicros: limits.personDayMicros, resetsAt: new Date(nextUtcDay(now)).toISOString() },
      month: { usedMicros: month.spent + month.reserved, limitMicros: limits.personMonthMicros, resetsAt: new Date(nextUtcMonth(now)).toISOString() },
      voiceSeconds: { day: { used: vd.used + vd.reserved, limit: limits.voiceDaySeconds }, month: { used: vm.used + vm.reserved, limit: limits.voiceMonthSeconds } },
      documents: { day: { used: this.documentsToday(userKey, now), limit: limits.documentsPerDay } },
    };
  }

  /** Documents read today (UTC), settled or still in progress. */
  private documentsToday(userKey: string, now: number): number {
    const settled = this.rows<{ n: number | null }>("SELECT SUM(requests) AS n FROM gw_usage WHERE day = ? AND user_key = ? AND feature = 'attachment'", dayPeriod(now).slice(2), userKey)[0]?.n ?? 0;
    const open = this.rows<{ n: number }>("SELECT COUNT(*) AS n FROM gw_reservations WHERE user_key = ? AND feature = 'attachment'", userKey)[0]?.n ?? 0;
    return settled + open;
  }

  /** True when the total budget for today or this month has no room left at all. */
  budgetExhausted(limits: GatewayLimits, now: number): boolean {
    const d = this.money(dayPeriod(now), TOTAL);
    const m = this.money(monthPeriod(now), TOTAL);
    return d.spent + d.reserved >= limits.totalDayMicros || m.spent + m.reserved >= limits.totalMonthMicros;
  }

  /** The owner's report: totals and each person (masked), never content. */
  report(limits: GatewayLimits, now: number) {
    const month = monthKey(now);
    const total = this.money(monthPeriod(now), TOTAL);
    const today = this.money(dayPeriod(now), TOTAL);
    const people = this.rows<{ label: string; spent: number; reserved: number; seconds: number | null; requests: number | null }>(
      `SELECT p.label AS label, COALESCE(s.spent, 0) AS spent, COALESCE(s.reserved, 0) AS reserved,
              (SELECT SUM(u.seconds) FROM gw_usage u WHERE u.user_key = p.user_key AND u.day LIKE ?) AS seconds,
              (SELECT SUM(u.requests) FROM gw_usage u WHERE u.user_key = p.user_key AND u.day LIKE ?) AS requests
         FROM gw_people p LEFT JOIN gw_spend s ON s.user_key = p.user_key AND s.period = ?
        ORDER BY spent DESC, label`,
      month + '%', month + '%', 'm:' + month,
    );
    const overruns = this.rows<{ count: number; excess: number }>('SELECT count, excess FROM gw_overruns WHERE month = ?', month)[0];
    return {
      month,
      paused: this.pauseState(),
      voiceOff: this.voiceOff(),
      calls: this.rows<{ n: number }>('SELECT COUNT(*) AS n FROM gw_calls')[0]?.n ?? 0,
      total: { spentMicros: total.spent, reservedMicros: total.reserved, limitMicros: limits.totalMonthMicros },
      today: { spentMicros: today.spent, reservedMicros: today.reserved, limitMicros: limits.totalDayMicros },
      people: people.map((p) => ({ label: p.label, spentMicros: p.spent, reservedMicros: p.reserved, requests: p.requests ?? 0, voiceSeconds: p.seconds ?? 0 })),
      overruns: { count: overruns?.count ?? 0, excessMicros: overruns?.excess ?? 0 },
    };
  }
}
