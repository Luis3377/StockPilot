import { describe, expect, it } from 'vitest';
import { GatewayLedgerCore, RESERVATION_TTL_MS, type GatewayLimits } from '../src/gateway/ledger';
import { memorySql } from './helpers';

const limits: GatewayLimits = {
  personDayMicros: 500_000, personMonthMicros: 3_000_000, personTurnsPerMinute: 10, personRequestsPerMinute: 40,
  totalDayMicros: 5_000_000, totalMonthMicros: 25_000_000, voiceDaySeconds: 600, voiceMonthSeconds: 3600, documentsPerDay: 3,
};
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);
const A = { userKey: 'a'.repeat(64), label: 'a…@e…' };
const B = { userKey: 'b'.repeat(64), label: 'b…@e…' };
let n = 0;
const begin = (core: GatewayLedgerCore, who: typeof A, estimateMicros: number, over: Partial<Parameters<GatewayLedgerCore['begin']>[0]> = {}) =>
  core.begin({ ...who, reservationId: 'r' + n++, feature: 'chat', estimateMicros, limits, now: NOW, ...over });

describe('gateway ledger', () => {
  it('reserves before a call and settles the real cost after', () => {
    const core = new GatewayLedgerCore(memorySql());
    const r = begin(core, A, 40_000);
    expect(r).toMatchObject({ ok: true, reservedMicros: 40_000 });
    expect(core.allowance(A.userKey, limits, NOW).day.usedMicros).toBe(40_000);
    expect(core.finish({ reservationId: (r as { reservationId: string }).reservationId, actualMicros: 12_345.2, now: NOW })).toEqual({ chargedMicros: 12_346, overrunMicros: 0, chargedSeconds: 0 });
    const a = core.allowance(A.userKey, limits, NOW);
    expect(a.day).toEqual({ usedMicros: 12_346, limitMicros: 500_000, resetsAt: '2026-12-28T00:00:00.000Z' });
    expect(a.month).toEqual({ usedMicros: 12_346, limitMicros: 3_000_000, resetsAt: '2027-01-01T00:00:00.000Z' });
    // Settling twice changes nothing.
    expect(core.finish({ reservationId: (r as { reservationId: string }).reservationId, actualMicros: 99_999, now: NOW }).chargedMicros).toBe(0);
  });

  it('refuses a call that would pass the person’s daily allowance, without reserving anything', () => {
    const core = new GatewayLedgerCore(memorySql());
    const first = begin(core, A, 300_000);
    expect(first.ok).toBe(true);
    expect(begin(core, A, 250_000)).toEqual({ ok: false, error: 'daily_allowance_used', retryAfterSeconds: 12 * 3600 });
    expect(core.allowance(A.userKey, limits, NOW).day.usedMicros).toBe(300_000);
    // Someone else is unaffected.
    expect(begin(core, B, 250_000).ok).toBe(true);
  });

  it('parallel calls cannot overspend: reservations count before anything settles', () => {
    const core = new GatewayLedgerCore(memorySql());
    expect(begin(core, A, 200_000).ok).toBe(true);
    expect(begin(core, A, 200_000).ok).toBe(true);
    expect(begin(core, A, 200_000)).toMatchObject({ ok: false, error: 'daily_allowance_used' });
  });

  it('enforces the monthly allowance across days, and a new month resets it', () => {
    const core = new GatewayLedgerCore(memorySql());
    const dec1 = Date.UTC(2026, 11, 1, 12);
    const day = 86_400_000;
    for (let d = 0; d < 6; d++) {
      const r = begin(core, A, 500_000, { now: dec1 + d * day });
      expect(r.ok).toBe(true);
      core.finish({ reservationId: (r as { reservationId: string }).reservationId, actualMicros: 500_000, now: dec1 + d * day });
    }
    // 6 × $0.50 = $3.00: the month is used up, even on a fresh day.
    expect(begin(core, A, 1, { now: dec1 + 6 * day })).toMatchObject({ ok: false, error: 'monthly_allowance_used' });
    expect(core.allowance(A.userKey, limits, dec1 + 6 * day).day.usedMicros).toBe(0);
    expect(begin(core, A, 1, { now: Date.UTC(2027, 0, 1, 0, 0, 1) }).ok).toBe(true);
  });

  it('the total daily and monthly budgets stop everyone', () => {
    const core = new GatewayLedgerCore(memorySql());
    const tight = { ...limits, totalDayMicros: 600_000 };
    expect(core.begin({ ...A, reservationId: 'x1', feature: 'chat', estimateMicros: 400_000, limits: tight, now: NOW }).ok).toBe(true);
    expect(core.begin({ ...B, reservationId: 'x2', feature: 'chat', estimateMicros: 300_000, limits: tight, now: NOW })).toEqual({ ok: false, error: 'budget_exhausted', retryAfterSeconds: 12 * 3600 });
    const monthly = { ...limits, totalMonthMicros: 100 };
    expect(core.begin({ ...B, reservationId: 'x3', feature: 'chat', estimateMicros: 1, limits: monthly, now: NOW })).toMatchObject({ ok: false, error: 'budget_exhausted' });
    expect(core.budgetExhausted(monthly, NOW)).toBe(true);
    expect(core.budgetExhausted(limits, NOW)).toBe(false);
  });

  it('charges the full reservation when the cost was never reported, and records overruns', () => {
    const core = new GatewayLedgerCore(memorySql());
    const lost = begin(core, A, 30_000) as { reservationId: string };
    expect(core.finish({ reservationId: lost.reservationId, actualMicros: Number.NaN, now: NOW }).chargedMicros).toBe(30_000);
    const over = begin(core, A, 10_000) as { reservationId: string };
    expect(core.finish({ reservationId: over.reservationId, actualMicros: 15_000, now: NOW })).toEqual({ chargedMicros: 15_000, overrunMicros: 5_000, chargedSeconds: 0 });
    expect(core.report(limits, NOW).overruns).toEqual({ count: 1, excessMicros: 5_000 });
  });

  it('charges abandoned reservations in full after the time limit', () => {
    const core = new GatewayLedgerCore(memorySql());
    begin(core, A, 70_000);
    begin(core, B, 1, { now: NOW + RESERVATION_TTL_MS + 1 });
    const report = core.report(limits, NOW + RESERVATION_TTL_MS + 1);
    expect(report.people.find((p) => p.label === A.label)).toMatchObject({ spentMicros: 70_000, reservedMicros: 0 });
  });

  it('limits new questions per minute per person', () => {
    const core = new GatewayLedgerCore(memorySql());
    const fast = { ...limits, personTurnsPerMinute: 2 };
    const go = (now: number) => core.begin({ ...A, reservationId: 'm' + n++, feature: 'chat', estimateMicros: 1, limits: fast, now });
    expect(go(NOW).ok).toBe(true);
    expect(go(NOW + 1000).ok).toBe(true);
    expect(go(NOW + 15_000)).toEqual({ ok: false, error: 'rate_limited', retryAfterSeconds: 45 });
    expect(go(NOW + 60_000).ok).toBe(true);
  });

  it('later tool rounds of a question don’t count as new questions, only towards the raw ceiling (GW-01)', () => {
    const core = new GatewayLedgerCore(memorySql());
    const tight = { ...limits, personTurnsPerMinute: 1, personRequestsPerMinute: 7 };
    const go = (newTurn: boolean, now = NOW) => core.begin({ ...A, reservationId: 'g' + n++, feature: 'chat', estimateMicros: 1, newTurn, limits: tight, now });
    // One question with all six tool rounds: seven requests, all allowed.
    expect(go(true).ok).toBe(true);
    for (let round = 0; round < 6; round++) expect(go(false).ok).toBe(true);
    // A second question this minute is refused, and so is an eighth request of any kind.
    expect(go(true)).toMatchObject({ ok: false, error: 'rate_limited' });
    expect(go(false)).toMatchObject({ ok: false, error: 'rate_limited' });
    // A refusal counts nothing: next minute both are free again.
    expect(go(true, NOW + 60_000).ok).toBe(true);
    // Another person is counted separately.
    expect(core.begin({ ...B, reservationId: 'g' + n++, feature: 'chat', estimateMicros: 1, limits: tight, now: NOW }).ok).toBe(true);
    // Left out, newTurn counts as a new question.
    expect(core.begin({ ...A, reservationId: 'g' + n++, feature: 'chat', estimateMicros: 1, limits: tight, now: NOW + 61_000 })).toMatchObject({ ok: false, error: 'rate_limited' });
  });

  it('the owner’s pause refuses every call before anything is counted', () => {
    const core = new GatewayLedgerCore(memorySql());
    expect(core.pause('testing the switch', NOW)).toEqual({ paused: true, reason: 'testing the switch', since: NOW });
    expect(begin(core, A, 1)).toEqual({ ok: false, error: 'paused' });
    expect(core.allowance(A.userKey, limits, NOW).day.usedMicros).toBe(0);
    expect(core.resume().paused).toBe(false);
    expect(begin(core, A, 1).ok).toBe(true);
  });

  it('reserves voice seconds, extends them, and charges what was used', () => {
    const core = new GatewayLedgerCore(memorySql());
    const v = begin(core, A, 50_000, { feature: 'voice', seconds: 120 }) as { reservationId: string };
    expect(core.allowance(A.userKey, limits, NOW).voiceSeconds.day).toEqual({ used: 120, limit: 600 });
    expect(core.extendVoice({ reservationId: v.reservationId, seconds: 120, estimateMicros: 50_000, limits, now: NOW + 100_000 })).toEqual({ ok: true, reservationId: v.reservationId, reservedMicros: 100_000, reservedSeconds: 240 });
    expect(core.finish({ reservationId: v.reservationId, actualMicros: 61_000, usedSeconds: 170.2, now: NOW + 200_000 })).toEqual({ chargedMicros: 61_000, overrunMicros: 0, chargedSeconds: 171 });
    const a = core.allowance(A.userKey, limits, NOW + 200_000);
    expect(a.voiceSeconds.day).toEqual({ used: 171, limit: 600 });
    expect(a.day.usedMicros).toBe(61_000);
  });

  it('refuses voice beyond the daily seconds, and an extension beyond them', () => {
    const core = new GatewayLedgerCore(memorySql());
    expect(begin(core, A, 1, { feature: 'voice', seconds: 700 })).toMatchObject({ ok: false, error: 'voice_allowance_used' });
    const v = begin(core, A, 1, { feature: 'voice', seconds: 540 }) as { reservationId: string };
    expect(core.extendVoice({ reservationId: v.reservationId, seconds: 120, estimateMicros: 1, limits, now: NOW })).toEqual({ ok: false, error: 'voice_allowance_used' });
    // An abandoned voice reservation is charged its full seconds.
    begin(core, B, 1, { now: NOW + RESERVATION_TTL_MS + 1 });
    expect(core.allowance(A.userKey, limits, NOW + RESERVATION_TTL_MS + 1).voiceSeconds.day.used).toBe(540);
  });

  it('records and withdraws consent per person', () => {
    const core = new GatewayLedgerCore(memorySql());
    expect(core.consentOf(A.userKey)).toBeNull();
    core.setConsent(A.userKey, A.label, '2027-01-v1', NOW);
    expect(core.consentOf(A.userKey)).toBe('2027-01-v1');
    expect(core.consentOf(B.userKey)).toBeNull();
    core.withdrawConsent(A.userKey);
    expect(core.consentOf(A.userKey)).toBeNull();
  });

  it('the owner’s report shows masked labels and amounts, never a user key', () => {
    const core = new GatewayLedgerCore(memorySql());
    const r = begin(core, A, 20_000) as { reservationId: string };
    core.finish({ reservationId: r.reservationId, actualMicros: 9_000, now: NOW });
    begin(core, B, 5_000);
    const report = core.report(limits, NOW);
    expect(report.total).toEqual({ spentMicros: 9_000, reservedMicros: 5_000, limitMicros: 25_000_000 });
    expect(report.people).toEqual([
      { label: 'a…@e…', spentMicros: 9_000, reservedMicros: 0, requests: 1, voiceSeconds: 0 },
      { label: 'b…@e…', spentMicros: 0, reservedMicros: 5_000, requests: 0, voiceSeconds: 0 },
    ]);
    expect(JSON.stringify(report)).not.toContain(A.userKey);
  });

  // ChatGPT's server review at ca24fa0 (docs/ai/ASK_CLIENT.md), case 1: confirmed and fixed.
  it('charges every reserved voice second when the duration is missing, and none only when it is 0', () => {
    const core = new GatewayLedgerCore(memorySql());
    const missing = begin(core, A, 10_000, { feature: 'voice', seconds: 15 }) as { reservationId: string };
    expect(core.finish({ reservationId: missing.reservationId, actualMicros: 4_000, now: NOW })).toEqual({ chargedMicros: 4_000, overrunMicros: 0, chargedSeconds: 15 });
    const unused = begin(core, A, 10_000, { feature: 'voice', seconds: 15 }) as { reservationId: string };
    expect(core.finish({ reservationId: unused.reservationId, actualMicros: 0, usedSeconds: 0, now: NOW }).chargedSeconds).toBe(0);
    const unknown = begin(core, A, 10_000, { feature: 'voice', seconds: 15 }) as { reservationId: string };
    expect(core.finish({ reservationId: unknown.reservationId, actualMicros: 1, usedSeconds: Number.NaN, now: NOW }).chargedSeconds).toBe(15);
    expect(core.allowance(A.userKey, limits, NOW).voiceSeconds.day.used).toBe(30);
  });

  // Case 2: confirmed and fixed. An extension after midnight UTC is held in the new day and month.
  it('a voice call extended past midnight UTC on Dec 31 counts the extension in the new day and month', () => {
    const core = new GatewayLedgerCore(memorySql());
    const before = Date.UTC(2026, 11, 31, 23, 59, 45);
    const after = Date.UTC(2027, 0, 1, 0, 0, 1);
    const v = core.begin({ ...A, reservationId: 'nye', feature: 'voice', estimateMicros: 3_000, seconds: 15, limits, now: before }) as { reservationId: string };
    expect(core.extendVoice({ reservationId: v.reservationId, seconds: 15, estimateMicros: 3_000, limits, now: after })).toMatchObject({ ok: true, reservedMicros: 6_000, reservedSeconds: 30 });
    // While the call runs, each day holds its own block.
    expect(core.allowance(A.userKey, limits, before).voiceSeconds.day.used).toBe(15);
    expect(core.allowance(A.userKey, limits, after).voiceSeconds).toEqual({ day: { used: 15, limit: 600 }, month: { used: 15, limit: 3600 } });
    expect(core.allowance(A.userKey, limits, after).day.usedMicros).toBe(3_000);
    // 22 seconds and 5,000 micros used: the first block fills first, the rest lands on Jan 1.
    core.finish({ reservationId: v.reservationId, actualMicros: 5_000, usedSeconds: 22, now: after + 20_000 });
    expect(core.allowance(A.userKey, limits, before).voiceSeconds.day.used).toBe(15);
    expect(core.allowance(A.userKey, limits, before).day.usedMicros).toBe(3_000);
    const jan1 = core.allowance(A.userKey, limits, after);
    expect(jan1.voiceSeconds).toEqual({ day: { used: 7, limit: 600 }, month: { used: 7, limit: 3600 } });
    expect(jan1.day.usedMicros).toBe(2_000);
    expect(jan1.month.usedMicros).toBe(2_000);
    expect(core.report(limits, after).total.spentMicros).toBe(2_000);
  });

  it('a new day’s extension is checked against the new day’s allowance', () => {
    const core = new GatewayLedgerCore(memorySql());
    const lateDec30 = Date.UTC(2026, 11, 30, 23, 50);
    const v = core.begin({ ...A, reservationId: 'late', feature: 'voice', estimateMicros: 1, seconds: 590, limits, now: lateDec30 }) as { reservationId: string };
    // On Dec 30 there are only 10 seconds left, but on Dec 31 the full 600 are free.
    expect(core.extendVoice({ reservationId: v.reservationId, seconds: 120, estimateMicros: 1, limits, now: lateDec30 + 60_000 })).toEqual({ ok: false, error: 'voice_allowance_used' });
    expect(core.extendVoice({ reservationId: v.reservationId, seconds: 120, estimateMicros: 1, limits, now: Date.UTC(2026, 11, 31, 0, 0, 5) }).ok).toBe(true);
  });
});

