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
}

export type Feature = 'chat' | 'voice' | 'attachment';

export type BeginError = 'paused' | 'rate_limited' | 'budget_exhausted' | 'daily_allowance_used' | 'monthly_allowance_used' | 'voice_allowance_used';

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
}

export interface PauseState {
  paused: boolean;
  reason: string | null;
  since: number | null;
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
    for (const r of this.rows<{ id: string }>('SELECT id FROM gw_reservations WHERE created_at < ?', now - RESERVATION_TTL_MS)) {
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
    this.sql.exec("DELETE FROM gw_settings WHERE key = 'paused'");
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
    };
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
      total: { spentMicros: total.spent, reservedMicros: total.reserved, limitMicros: limits.totalMonthMicros },
      today: { spentMicros: today.spent, reservedMicros: today.reserved, limitMicros: limits.totalDayMicros },
      people: people.map((p) => ({ label: p.label, spentMicros: p.spent, reservedMicros: p.reserved, requests: p.requests ?? 0, voiceSeconds: p.seconds ?? 0 })),
      overruns: { count: overruns?.count ?? 0, excessMicros: overruns?.excess ?? 0 },
    };
  }
}
