// What a dataset holds, for "Erase all data": whether there's anything to erase, and a plain list
// of it for the confirmation (SP-026). Pure: reads AppData only.
//
// Every list, map and optional record in AppData is checked, not just the familiar ones, so a kind
// of record added later can't be missed: anything not named below is counted as "other records".

import type { AppData } from '../domain/types';
import { emptyData } from '../domain/types';
import { plural } from '../domain/format';

export interface StoredRecordCount {
  /** Dotted path in AppData, e.g. "marketplace.payouts". */
  path: string;
  count: number;
  /** "4 payouts". */
  text: string;
}

/** Named kinds, in the order the confirmation lists them. [path, singular, plural]. */
const NAMED: [string, string, string?][] = [
  ['items', 'item'],
  ['sales', 'sale'],
  ['lots', 'bulk lot'],
  ['adjustments', 'quantity change'],
  ['countHistory', 'finished count'],
  ['countDraft', 'count in progress', 'counts in progress'],
  ['marketplace.imports', 'imported report'],
  ['marketplace.transactions', 'marketplace transaction'],
  ['marketplace.payouts', 'payout'],
  ['bidPlans', 'Max Bid plan'],
  ['sourcing.sources', 'source'],
  ['sourcing.sessions', 'sourcing trip'],
  ['sourcing.timeEntries', 'time entry', 'time entries'],
  ['sourcing.timer', 'running timer'],
  ['planning.categories', 'reserve'],
  ['planning.entries', 'set-aside record'],
  ['planning.obligations', 'planned expense'],
  ['monthlyClose.closes', 'month-end close'],
  ['yearEnd.reviews', 'year-end review'],
  ['yearEnd.counts', 'year-end count'],
];

/** Kept alongside the records above (history, logs, decisions): listed together as one line. */
const HISTORY = [
  'snapshots',
  'inventoryLedger.events',
  'marketplace.matches',
  'marketplace.reviews',
  'marketplace.log',
  'sourcing.changes',
  'monthlyClose.decisions',
  'monthlyClose.audit',
  'yearEnd.decisions',
  'yearEnd.audit',
  'planning.audit',
];

/** Not records: the schema version, and when the inventory ledger started (set again on erase). */
const IGNORED = new Set(['schemaVersion', 'inventoryLedger.startedAt']);

function containerPaths(value: unknown, path: string[] = []): string[] {
  if (Array.isArray(value) || value === null) return [path.join('.')];
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return [path.join('.')];
    return entries.flatMap(([k, v]) => containerPaths(v, [...path, k]));
  }
  return [];
}

const ALL_PATHS = containerPaths(emptyData()).filter((p) => !IGNORED.has(p));

function countAt(data: AppData, path: string): number {
  let v: unknown = data;
  for (const key of path.split('.')) v = v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined;
  if (Array.isArray(v)) return v.length;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'object') return Object.keys(v).length;
  return 1;
}

/** Each kind of record the dataset holds, with how many. Empty when there's nothing to erase. */
export function storedRecords(data: AppData): StoredRecordCount[] {
  const out: StoredRecordCount[] = [];
  const named = new Set<string>();
  for (const [path, one, many] of NAMED) {
    named.add(path);
    const count = countAt(data, path);
    if (count) out.push({ path, count, text: plural(count, one, many) });
  }
  const history = HISTORY.reduce((n, p) => n + countAt(data, p), 0);
  const other = ALL_PATHS.filter((p) => !named.has(p) && !HISTORY.includes(p)).reduce((n, p) => n + countAt(data, p), 0);
  if (other) out.push({ path: 'other', count: other, text: plural(other, 'other record') });
  if (history) out.push({ path: 'history', count: history, text: `${plural(history, 'history and log entry', 'history and log entries')}` });
  return out;
}

export function hasStoredRecords(data: AppData): boolean {
  return ALL_PATHS.some((p) => countAt(data, p) > 0);
}
