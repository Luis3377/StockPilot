// Usage, limit and budget tracking for the scanner.
//
// This logic runs inside a single Durable Object ("global" ledger) on its SQLite storage.
// Every method is synchronous: a Durable Object handles one call at a time and these methods
// never await, so each check-and-update below is atomic. Two simultaneous scans can't both
// slip past the same limit, and reservations stop parallel calls from overspending the budget.

import type { Limits } from './config';

/** The subset of Cloudflare's SqlStorage used here (an adapter backs it with node:sqlite in tests). */
export interface SqlLike {
  exec(query: string, ...bindings: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
}

export const FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_WINDOW = 10;
/** A reservation not settled within this time (e.g. the Worker was killed) is charged in full. */
export const RESERVATION_TTL_MS = 10 * 60 * 1000;

const DAY_MS = 86_400_000;

export type BeginError =
  | 'too_many_attempts'
  | 'invalid_code'
  | 'code_revoked'
  | 'code_expired'
  | 'rate_limited'
  | 'code_daily_limit'
  | 'global_daily_limit'
  | 'global_rate_limited'
  | 'code_monthly_budget'
  | 'budget_exhausted'
  | 'paused';

export type BeginResult =
  | { ok: true; reservationId: string; codeId: string; label: string; scansLeftToday: number; expiresAt: number; reservedMicros: number }
  | { ok: false; error: BeginError; retryAfterSeconds?: number };

export interface FinishResult {
  /** What was charged to the month (0 if the reservation was already settled). */
  chargedMicros: number;
  /** How far the charge went over the reservation (0 normally). */
  overrunMicros: number;
}

export interface OverrunSummary {
  /** Scans this month that cost more than was reserved for them. */
  count: number;
  /** Total cost above the reservations. */
  excessMicros: number;
  /** The most expensive of those scans; later reservations are raised to at least this. */
  maxScanMicros: number;
}

export type StatusResult =
  | { ok: true; codeId: string; label: string; scansLeftToday: number; dailyLimit: number; expiresAt: number }
  | { ok: false; error: Extract<BeginError, 'too_many_attempts' | 'invalid_code' | 'code_revoked' | 'code_expired' | 'paused'>; retryAfterSeconds?: number };

/** What an AI request was for, kept with its cost for the usage report. */
export type UsageMode = 'scan' | 'interpret' | 'explain';

export interface PauseState {
  paused: boolean;
  reason: string | null;
  since: number | null;
}

/** Share of the monthly budget at which the usage report starts warning. */
export const BUDGET_WARNING_PERCENTS = [50, 80, 95] as const;

export interface CodeSummary {
  id: string;
  label: string;
  dailyLimit: number;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
  scansToday: number;
}

interface CodeRow extends Record<string, unknown> {
  id: string;
  hash: string;
  label: string;
  daily_limit: number;
  created_at: number;
  expires_at: number;
  revoked_at: number | null;
}

export const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);
export const monthKey = (now: number) => new Date(now).toISOString().slice(0, 7);
const secondsUntilNextUtcDay = (now: number) => Math.ceil((DAY_MS - (now % DAY_MS)) / 1000);

export class LedgerCore {
  private rows<T>(query: string, ...bindings: (string | number | null)[]): T[] {
    return this.sql.exec(query, ...bindings).toArray() as unknown as T[];
  }

  constructor(private sql: SqlLike) {
    for (const statement of [
      `CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL,
        daily_limit INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER)`,
      `CREATE TABLE IF NOT EXISTS daily_usage (day TEXT NOT NULL, code_id TEXT NOT NULL, scans INTEGER NOT NULL,
        PRIMARY KEY (day, code_id))`,
      `CREATE TABLE IF NOT EXISTS minute_usage (code_id TEXT NOT NULL, minute INTEGER NOT NULL, scans INTEGER NOT NULL,
        PRIMARY KEY (code_id, minute))`,
      `CREATE TABLE IF NOT EXISTS monthly_spend (month TEXT PRIMARY KEY, spent_micros INTEGER NOT NULL, reserved_micros INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, code_id TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL,
        estimate_micros INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS auth_failures (client_key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, failures INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS overruns (month TEXT PRIMARY KEY, count INTEGER NOT NULL, excess_micros INTEGER NOT NULL,
        max_scan_micros INTEGER NOT NULL)`,
      // Added for the owner AI test (new tables only, so an existing ledger keeps its data).
      `CREATE TABLE IF NOT EXISTS code_monthly_spend (month TEXT NOT NULL, code_id TEXT NOT NULL, spent_micros INTEGER NOT NULL,
        reserved_micros INTEGER NOT NULL, PRIMARY KEY (month, code_id))`,
      `CREATE TABLE IF NOT EXISTS daily_spend (day TEXT NOT NULL, code_id TEXT NOT NULL, mode TEXT NOT NULL, requests INTEGER NOT NULL,
        spent_micros INTEGER NOT NULL, PRIMARY KEY (day, code_id, mode))`,
      `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
    ]) {
      this.sql.exec(statement);
    }
  }

  // -------------------------------------------------------------------------
  // Invitation codes (admin)
  // -------------------------------------------------------------------------

  createCode(args: { id: string; hash: string; label: string; dailyLimit: number; expiresAt: number; now: number }): CodeSummary {
    this.sql.exec(
      'INSERT INTO codes (id, hash, label, daily_limit, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, NULL)',
      args.id,
      args.hash,
      args.label,
      args.dailyLimit,
      args.now,
      args.expiresAt,
    );
    return { id: args.id, label: args.label, dailyLimit: args.dailyLimit, createdAt: args.now, expiresAt: args.expiresAt, revokedAt: null, scansToday: 0 };
  }

  listCodes(now: number): CodeSummary[] {
    const today = dayKey(now);
    return this.rows<CodeRow & { scans_today: number | null }>(
        `SELECT c.*, u.scans AS scans_today FROM codes c
         LEFT JOIN daily_usage u ON u.code_id = c.id AND u.day = ? ORDER BY c.created_at`,
        today,
      )
      .map((r: CodeRow & { scans_today: number | null }) => ({
        id: r.id,
        label: r.label,
        dailyLimit: r.daily_limit,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        revokedAt: r.revoked_at,
        scansToday: r.scans_today ?? 0,
      }));
  }

  /** Revokes a code immediately. Returns false if it doesn't exist. */
  revokeCode(id: string, now: number): boolean {
    const rows = this.rows<{ id: string }>('UPDATE codes SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ? RETURNING id', now, id);
    return rows.length > 0;
  }

  // -------------------------------------------------------------------------
  // Emergency pause (admin): stops every AI request at once, until resumed
  // -------------------------------------------------------------------------

  pauseState(): PauseState {
    const row = this.rows<{ value: string; updated_at: number }>("SELECT value, updated_at FROM settings WHERE key = 'paused'")[0];
    return row ? { paused: true, reason: row.value || null, since: row.updated_at } : { paused: false, reason: null, since: null };
  }

  pause(reason: string, now: number): PauseState {
    this.sql.exec(
      `INSERT INTO settings (key, value, updated_at) VALUES ('paused', ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      reason.slice(0, 200),
      now,
    );
    return this.pauseState();
  }

  resume(): PauseState {
    this.sql.exec("DELETE FROM settings WHERE key = 'paused'");
    return this.pauseState();
  }

  // -------------------------------------------------------------------------
  // Failed-attempt throttling (brute-force protection)
  // -------------------------------------------------------------------------

  /** Seconds the client must wait, or 0 if it may try again. */
  throttledFor(clientKey: string, now: number): number {
    const row = this.rows<{ window_start: number; failures: number }>('SELECT window_start, failures FROM auth_failures WHERE client_key = ?', clientKey)[0];
    if (!row || now - row.window_start >= FAILURE_WINDOW_MS) return 0;
    return row.failures >= MAX_FAILURES_PER_WINDOW ? Math.ceil((row.window_start + FAILURE_WINDOW_MS - now) / 1000) : 0;
  }

  recordFailure(clientKey: string, now: number): void {
    const row = this.rows<{ window_start: number }>('SELECT window_start FROM auth_failures WHERE client_key = ?', clientKey)[0];
    if (!row || now - row.window_start >= FAILURE_WINDOW_MS) {
      this.sql.exec('INSERT OR REPLACE INTO auth_failures (client_key, window_start, failures) VALUES (?, ?, 1)', clientKey, now);
    } else {
      this.sql.exec('UPDATE auth_failures SET failures = failures + 1 WHERE client_key = ?', clientKey);
    }
  }

  private authenticate(codeHash: string | null, clientKey: string, now: number) {
    const wait = this.throttledFor(clientKey, now);
    if (wait > 0) return { ok: false as const, error: 'too_many_attempts' as const, retryAfterSeconds: wait };
    const code = codeHash ? this.rows<CodeRow>('SELECT * FROM codes WHERE hash = ?', codeHash)[0] : undefined;
    const error: 'invalid_code' | 'code_revoked' | 'code_expired' | null = !code
      ? 'invalid_code'
      : code.revoked_at !== null
        ? 'code_revoked'
        : code.expires_at <= now
          ? 'code_expired'
          : null;
    if (error) {
      this.recordFailure(clientKey, now);
      return { ok: false as const, error };
    }
    return { ok: true as const, code: code! };
  }

  // -------------------------------------------------------------------------
  // Scans
  // -------------------------------------------------------------------------

  private scansOn(day: string, codeId: string): number {
    return this.rows<{ scans: number }>('SELECT scans FROM daily_usage WHERE day = ? AND code_id = ?', day, codeId)[0]?.scans ?? 0;
  }

  private addScans(day: string, codeId: string, delta: number): void {
    this.sql.exec(
      `INSERT INTO daily_usage (day, code_id, scans) VALUES (?, ?, MAX(?, 0))
       ON CONFLICT (day, code_id) DO UPDATE SET scans = MAX(scans + ?, 0)`,
      day,
      codeId,
      delta,
      delta,
    );
  }

  private spend(month: string): { spent: number; reserved: number } {
    const row = this.rows<{ spent_micros: number; reserved_micros: number }>('SELECT spent_micros, reserved_micros FROM monthly_spend WHERE month = ?', month)[0];
    return { spent: row?.spent_micros ?? 0, reserved: row?.reserved_micros ?? 0 };
  }

  private adjustSpend(month: string, spentDelta: number, reservedDelta: number): void {
    this.sql.exec(
      `INSERT INTO monthly_spend (month, spent_micros, reserved_micros) VALUES (?, MAX(?, 0), MAX(?, 0))
       ON CONFLICT (month) DO UPDATE SET spent_micros = MAX(spent_micros + ?, 0), reserved_micros = MAX(reserved_micros + ?, 0)`,
      month,
      spentDelta,
      reservedDelta,
      spentDelta,
      reservedDelta,
    );
  }

  private codeSpend(month: string, codeId: string): { spent: number; reserved: number } {
    const row = this.rows<{ spent_micros: number; reserved_micros: number }>(
      'SELECT spent_micros, reserved_micros FROM code_monthly_spend WHERE month = ? AND code_id = ?',
      month,
      codeId,
    )[0];
    return { spent: row?.spent_micros ?? 0, reserved: row?.reserved_micros ?? 0 };
  }

  private adjustCodeSpend(month: string, codeId: string, spentDelta: number, reservedDelta: number): void {
    this.sql.exec(
      `INSERT INTO code_monthly_spend (month, code_id, spent_micros, reserved_micros) VALUES (?, ?, MAX(?, 0), MAX(?, 0))
       ON CONFLICT (month, code_id) DO UPDATE SET spent_micros = MAX(spent_micros + ?, 0), reserved_micros = MAX(reserved_micros + ?, 0)`,
      month,
      codeId,
      spentDelta,
      reservedDelta,
      spentDelta,
      reservedDelta,
    );
  }

  /** Records one AI request and what it was charged, by day, code and purpose. */
  private logSpend(day: string, codeId: string, mode: string, chargedMicros: number): void {
    this.sql.exec(
      `INSERT INTO daily_spend (day, code_id, mode, requests, spent_micros) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT (day, code_id, mode) DO UPDATE SET requests = requests + 1, spent_micros = spent_micros + ?`,
      day,
      codeId,
      mode,
      chargedMicros,
      chargedMicros,
    );
  }

  overruns(month: string): OverrunSummary {
    const row = this.rows<{ count: number; excess_micros: number; max_scan_micros: number }>('SELECT * FROM overruns WHERE month = ?', month)[0];
    return { count: row?.count ?? 0, excessMicros: row?.excess_micros ?? 0, maxScanMicros: row?.max_scan_micros ?? 0 };
  }

  /** Charges abandoned reservations in full and drops old bookkeeping rows. */
  private housekeeping(now: number): void {
    const stale = this.rows<{ id: string; code_id: string; day: string; month: string; estimate_micros: number }>(
      'SELECT id, code_id, day, month, estimate_micros FROM reservations WHERE created_at <= ?',
      now - RESERVATION_TTL_MS,
    );
    for (const r of stale) {
      this.adjustSpend(r.month, r.estimate_micros, -r.estimate_micros);
      this.adjustCodeSpend(r.month, r.code_id, r.estimate_micros, -r.estimate_micros);
      this.logSpend(r.day, r.code_id, 'abandoned', r.estimate_micros);
      this.sql.exec('DELETE FROM reservations WHERE id = ?', r.id);
    }
    this.sql.exec('DELETE FROM daily_spend WHERE day < ?', dayKey(now - 400 * DAY_MS));
    this.sql.exec('DELETE FROM minute_usage WHERE minute < ?', Math.floor(now / 60_000) - 5);
    this.sql.exec('DELETE FROM daily_usage WHERE day < ?', dayKey(now - 60 * DAY_MS));
    this.sql.exec('DELETE FROM auth_failures WHERE window_start < ?', now - FAILURE_WINDOW_MS);
  }

  /**
   * Authenticates the code and, if every limit allows it, counts the scan and reserves its
   * worst-case cost against this month's budget. Call finishScan when the AI call ends.
   *
   * The reservation is the caller's worst-case estimate, raised to the most expensive scan
   * seen this month if one ever cost more than its estimate. So if the estimate turns out to
   * be too low, the budget self-corrects after the first overrun instead of being exceeded by
   * every scan in flight.
   */
  beginScan(args: { codeHash: string | null; clientKey: string; reservationId: string; estimateMicros: number; limits: Limits; now: number }): BeginResult {
    const { now, limits } = args;
    this.housekeeping(now);
    // The emergency pause comes first: nothing is checked, counted or reserved while it's on.
    if (this.pauseState().paused) return { ok: false, error: 'paused' };
    const auth = this.authenticate(args.codeHash, args.clientKey, now);
    if (!auth.ok) return auth;
    const code = auth.code;
    const day = dayKey(now);
    const month = monthKey(now);
    const minute = Math.floor(now / 60_000);

    const minuteScans =
      this.rows<{ scans: number }>('SELECT scans FROM minute_usage WHERE code_id = ? AND minute = ?', code.id, minute)[0]?.scans ?? 0;
    const nextMinute = 60 - Math.floor((now % 60_000) / 1000);
    if (minuteScans >= limits.perMinutePerCode) return { ok: false, error: 'rate_limited', retryAfterSeconds: nextMinute };
    if (limits.perMinuteGlobal !== null) {
      const allScans = this.rows<{ scans: number }>("SELECT scans FROM minute_usage WHERE code_id = '*' AND minute = ?", minute)[0]?.scans ?? 0;
      if (allScans >= limits.perMinuteGlobal) return { ok: false, error: 'global_rate_limited', retryAfterSeconds: nextMinute };
    }
    const codeScans = this.scansOn(day, code.id);
    if (codeScans >= code.daily_limit) return { ok: false, error: 'code_daily_limit', retryAfterSeconds: secondsUntilNextUtcDay(now) };
    if (this.scansOn(day, '*') >= limits.dailyGlobal) return { ok: false, error: 'global_daily_limit', retryAfterSeconds: secondsUntilNextUtcDay(now) };
    const reserve = Math.max(Math.ceil(args.estimateMicros), this.overruns(month).maxScanMicros);
    const { spent, reserved } = this.spend(month);
    if (spent + reserved + reserve > limits.monthlyBudgetMicros) return { ok: false, error: 'budget_exhausted' };
    if (limits.monthlyPerCodeMicros !== null) {
      const mine = this.codeSpend(month, code.id);
      if (mine.spent + mine.reserved + reserve > limits.monthlyPerCodeMicros) return { ok: false, error: 'code_monthly_budget' };
    }

    this.addScans(day, code.id, 1);
    this.addScans(day, '*', 1);
    for (const id of [code.id, '*']) {
      this.sql.exec(
        `INSERT INTO minute_usage (code_id, minute, scans) VALUES (?, ?, 1)
         ON CONFLICT (code_id, minute) DO UPDATE SET scans = scans + 1`,
        id,
        minute,
      );
    }
    this.adjustSpend(month, 0, reserve);
    this.adjustCodeSpend(month, code.id, 0, reserve);
    this.sql.exec(
      'INSERT INTO reservations (id, code_id, day, month, estimate_micros, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      args.reservationId,
      code.id,
      day,
      month,
      reserve,
      now,
    );
    return {
      ok: true,
      reservationId: args.reservationId,
      codeId: code.id,
      label: code.label,
      scansLeftToday: Math.max(0, code.daily_limit - codeScans - 1),
      expiresAt: code.expires_at,
      reservedMicros: reserve,
    };
  }

  /**
   * Replaces a reservation with the actual cost. A cost above the reservation is still
   * charged in full and recorded as an overrun (see beginScan). `refundScan` gives the scan
   * back to the tester's daily allowance (used when nothing was charged).
   */
  finishScan(args: { reservationId: string; actualMicros: number; refundScan: boolean; mode?: UsageMode }): FinishResult {
    const r = this.rows<{ code_id: string; day: string; month: string; estimate_micros: number }>(
        'SELECT code_id, day, month, estimate_micros FROM reservations WHERE id = ?',
        args.reservationId,
      )[0];
    if (!r) return { chargedMicros: 0, overrunMicros: 0 }; // Already settled (or charged in full by housekeeping).
    const charged = Number.isFinite(args.actualMicros) ? Math.max(0, Math.ceil(args.actualMicros)) : r.estimate_micros;
    this.adjustSpend(r.month, charged, -r.estimate_micros);
    this.adjustCodeSpend(r.month, r.code_id, charged, -r.estimate_micros);
    this.logSpend(r.day, r.code_id, args.mode ?? 'scan', charged);
    const overrun = Math.max(0, charged - r.estimate_micros);
    if (overrun > 0) {
      this.sql.exec(
        `INSERT INTO overruns (month, count, excess_micros, max_scan_micros) VALUES (?, 1, ?, ?)
         ON CONFLICT (month) DO UPDATE SET count = count + 1, excess_micros = excess_micros + ?, max_scan_micros = MAX(max_scan_micros, ?)`,
        r.month,
        overrun,
        charged,
        overrun,
        charged,
      );
    }
    if (args.refundScan) {
      this.addScans(r.day, r.code_id, -1);
      this.addScans(r.day, '*', -1);
    }
    this.sql.exec('DELETE FROM reservations WHERE id = ?', args.reservationId);
    return { chargedMicros: charged, overrunMicros: overrun };
  }

  status(args: { codeHash: string | null; clientKey: string; now: number }): StatusResult {
    if (this.pauseState().paused) return { ok: false, error: 'paused' };
    const auth = this.authenticate(args.codeHash, args.clientKey, args.now);
    if (!auth.ok) return auth;
    const used = this.scansOn(dayKey(args.now), auth.code.id);
    return {
      ok: true,
      codeId: auth.code.id,
      label: auth.code.label,
      dailyLimit: auth.code.daily_limit,
      scansLeftToday: Math.max(0, auth.code.daily_limit - used),
      expiresAt: auth.code.expires_at,
    };
  }

  /**
   * The owner's usage report: this month's spend against the budget (total, per code, per
   * purpose), the last 31 days, a month-end projection at the current pace, and warnings.
   */
  usage(now: number, limits: Limits) {
    const month = monthKey(now);
    const { spent, reserved } = this.spend(month);
    const budget = limits.monthlyBudgetMicros;
    const percentUsed = budget > 0 ? Math.round(((spent + reserved) / budget) * 1000) / 10 : spent + reserved > 0 ? 100 : 0;

    const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
    const monthEnd = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1);
    const elapsed = Math.max(now - monthStart, 60 * 60 * 1000); // at least an hour, so day one isn't wild
    const projectedMonthMicros = Math.ceil((spent * (monthEnd - monthStart)) / elapsed);

    const perCode = this.rows<{ code_id: string; label: string | null; spent_micros: number; reserved_micros: number }>(
      `SELECT s.code_id, c.label, s.spent_micros, s.reserved_micros FROM code_monthly_spend s
       LEFT JOIN codes c ON c.id = s.code_id WHERE s.month = ? ORDER BY s.spent_micros DESC`,
      month,
    ).map((r) => ({
      codeId: r.code_id,
      label: r.label ?? '(deleted code)',
      spentMicros: r.spent_micros,
      reservedMicros: r.reserved_micros,
      capMicros: limits.monthlyPerCodeMicros,
    }));
    const byMode = this.rows<{ mode: string; requests: number; spent_micros: number }>(
      `SELECT mode, SUM(requests) AS requests, SUM(spent_micros) AS spent_micros FROM daily_spend
       WHERE day >= ? AND day < ? GROUP BY mode ORDER BY mode`,
      dayKey(monthStart),
      dayKey(monthEnd),
    ).map((r) => ({ mode: r.mode, requests: r.requests, spentMicros: r.spent_micros }));
    const days = this.rows<{ day: string; requests: number; spent_micros: number }>(
      `SELECT day, SUM(requests) AS requests, SUM(spent_micros) AS spent_micros FROM daily_spend
       WHERE day > ? GROUP BY day ORDER BY day`,
      dayKey(now - 31 * DAY_MS),
    ).map((r) => ({ day: r.day, requests: r.requests, spentMicros: r.spent_micros }));

    const warnings: string[] = [];
    const pause = this.pauseState();
    if (pause.paused) warnings.push(`AI is paused${pause.reason ? `: ${pause.reason}` : ''}.`);
    const passed = BUDGET_WARNING_PERCENTS.filter((p) => percentUsed >= p);
    if (passed.length) warnings.push(`${passed[passed.length - 1]}% of this month's AI budget is used or reserved.`);
    if (budget > 0 && projectedMonthMicros > budget) warnings.push('At this pace the monthly budget runs out before the month ends; AI then pauses until next month.');
    const overruns = this.overruns(month);
    if (overruns.count > 0) warnings.push(`${overruns.count} request(s) cost more than was reserved; check the prices in config.ts.`);
    for (const c of perCode) {
      if (c.capMicros !== null && c.capMicros > 0 && c.spentMicros + c.reservedMicros >= c.capMicros * 0.8) {
        warnings.push(`Code "${c.label}" has used 80% or more of its monthly allowance.`);
      }
    }

    return {
      overruns,
      day: dayKey(now),
      scansToday: this.scansOn(dayKey(now), '*'),
      dailyGlobalLimit: limits.dailyGlobal,
      month,
      spentMicros: spent,
      reservedMicros: reserved,
      monthlyBudgetMicros: budget,
      monthlyPerCodeMicros: limits.monthlyPerCodeMicros,
      percentUsed,
      projectedMonthMicros,
      paused: pause,
      perCode,
      byMode,
      days,
      warnings,
    };
  }
}
