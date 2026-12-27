import { DomainError } from '../domain/errors';
import type { AppData, DatasetId, PhotoRecord, Settings } from '../domain/types';
import { sanitizeAppData, sanitizeSettings } from './sanitize';

export const BACKUP_FORMAT = 'stockpilot-backup';
/** The newest backup version this build reads. */
export const BACKUP_VERSION = 2;

/**
 * The version a backup of `data` is written as. Version 1 is what every StockPilot reads, so it's
 * used unless the data holds something an older build would misread: a lot split by price paid
 * (an older build would load it as split by resale estimates, and change its meaning without a
 * word), or a line's price paid or hand-set cost (which it would drop). Those backups are version
 * 2, and every older build refuses them with "made by a newer version" instead of restoring them
 * wrongly. Builds since the backup format began all check this number.
 */
export function backupVersionFor(data: AppData): 1 | 2 {
  const pricePaid = data.lots.some(
    (lot) =>
      lot.method === 'price_paid' ||
      lot.lines.some((l) => l.pricePaid != null || l.adjustedFrom != null) ||
      lot.history.some((h) => h.previousMethod === 'price_paid' || h.newMethod === 'price_paid' || h.lines.some((c) => c.previousPricePaid != null || c.newPricePaid != null)),
  );
  return pricePaid ? 2 : 1;
}

export interface BackupPhoto {
  id: string;
  full: string;
  thumb: string;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  app: 'StockPilot';
  exportedAt: string;
  dataset: DatasetId;
  settings: Settings;
  data: AppData;
  photos: BackupPhoto[];
}

export function createBackup(dataset: DatasetId, settings: Settings, data: AppData, photos: PhotoRecord[]): BackupFile {
  const referenced = new Set(data.items.flatMap((i) => i.photoIds));
  return {
    format: BACKUP_FORMAT,
    version: backupVersionFor(data),
    app: 'StockPilot',
    exportedAt: new Date().toISOString(),
    dataset,
    settings,
    data,
    photos: photos.filter((p) => referenced.has(p.id)).map(({ id, full, thumb }) => ({ id, full, thumb })),
  };
}

export interface ParsedBackup {
  exportedAt: string;
  dataset: DatasetId;
  settings: Settings;
  data: AppData;
  photos: BackupPhoto[];
  /** What in the file can't be restored as it is (damaged records, missing photos). Empty when complete. */
  problems: string[];
}

/** How many records of each kind: array lengths at the top level and one level down (e.g. "sourcing.trips"). */
export function countRecords(data: unknown): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!data || typeof data !== 'object') return counts;
  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value)) counts[key] = value.length;
    else if (value && typeof value === 'object') {
      for (const [sub, inner] of Object.entries(value)) if (Array.isArray(inner)) counts[`${key}.${sub}`] = inner.length;
    }
  }
  return counts;
}

const LABELS: Record<string, [string, string]> = {
  items: ['item', 'items'],
  sales: ['sale', 'sales'],
  adjustments: ['adjustment', 'adjustments'],
  countHistory: ['count', 'counts'],
  snapshots: ['value snapshot', 'value snapshots'],
  lots: ['bulk lot', 'bulk lots'],
  bidPlans: ['Max Bid plan', 'Max Bid plans'],
};
const label = (key: string, n: number) => {
  const l = LABELS[key];
  return l ? `${n} ${n === 1 ? l[0] : l[1]}` : `${n} ${key} record${n === 1 ? '' : 's'}`;
};

/** Records present in `raw` that didn't survive into `clean` (damaged or unreadable). */
function lostRecords(raw: unknown, clean: AppData): string[] {
  const before = countRecords(raw);
  const after = countRecords(clean);
  return Object.entries(before)
    .filter(([key, n]) => key in after && n > after[key])
    .map(([key, n]) => label(key, n - after[key]));
}

/** Same value regardless of object key order, so two copies of the same records compare equal. */
// A key set to null and a missing key mean the same thing to the app (e.g. an item's
// `sessionId: null` is read back as no session), so both are left out of the comparison.
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] != null)
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export interface BackupCheck {
  ok: boolean;
  problems: string[];
}

/**
 * Reads a backup back exactly as Restore would, and confirms it gives back the same records and
 * photos. Run on every backup before it's reported as saved.
 */
export function verifyBackup(file: BackupFile, text: string): BackupCheck {
  let parsed: ParsedBackup;
  try {
    parsed = parseBackup(text);
  } catch (e) {
    // Shown after "checking it found a problem: …", about the file just saved, not one being chosen.
    if (e instanceof Error && e.message === UNREADABLE_BACKUP) return { ok: false, problems: ['the saved file couldn’t be read back (it may be incomplete)'] };
    return { ok: false, problems: [e instanceof Error ? e.message : 'The file could not be read back.'] };
  }
  const problems = [...parsed.problems];
  if (parsed.photos.length < file.photos.length) problems.push(`${file.photos.length - parsed.photos.length} photo(s) couldn’t be read back`);
  if (!problems.length && stable(parsed.data) !== stable(file.data)) problems.push('some details would read back differently');
  return { ok: problems.length === 0, problems };
}

/**
 * A chosen file that can't be read at all: usually cut short (an interrupted download, copy or
 * sync) or not a backup. Says what to do instead of naming the file format.
 */
export const UNREADABLE_BACKUP = 'We couldn’t open this backup. The file may be incomplete or damaged. Please choose another StockPilot backup.';

const isImageDataUrl = (v: unknown): v is string => typeof v === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,/.test(v);

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DomainError(UNREADABLE_BACKUP);
  }
  if (typeof raw !== 'object' || raw === null || (raw as { format?: unknown }).format !== BACKUP_FORMAT) {
    throw new DomainError("This file isn't a StockPilot backup.");
  }
  const b = raw as Record<string, unknown>;
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new DomainError('This backup was made by a newer version of StockPilot. Update the app and try again.');
  }
  const data = sanitizeAppData(b.data);
  const problems = lostRecords(b.data, data).map((what) => `${what} in the file ${what.startsWith('1 ') ? 'is' : 'are'} damaged and can’t be restored`);
  const photos = Array.isArray(b.photos)
    ? b.photos.filter(
        (p): p is BackupPhoto =>
          typeof p === 'object' && p !== null && typeof p.id === 'string' && isImageDataUrl(p.full) && isImageDataUrl(p.thumb),
      )
    : [];
  // Drop references to photos that aren't in the file so the UI never shows broken images.
  const photoIds = new Set(photos.map((p) => p.id));
  const missing = new Set(data.items.flatMap((i) => i.photoIds).filter((id) => !photoIds.has(id))).size;
  if (missing) problems.push(`${missing} photo${missing === 1 ? ' is' : 's are'} missing from the file (those items are restored without ${missing === 1 ? 'it' : 'them'})`);
  data.items = data.items.map((i) => ({ ...i, photoIds: i.photoIds.filter((id) => photoIds.has(id)) }));
  return {
    exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
    dataset: b.dataset === 'demo' ? 'demo' : 'real',
    settings: sanitizeSettings(b.settings),
    data,
    photos,
    problems,
  };
}
