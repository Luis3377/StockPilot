// "Copy diagnostics": a short technical summary to paste into a bug report. It says which version,
// browser and settings are in use and HOW MANY records exist, never what they are: no names, notes,
// prices, amounts, sources, photos or invite codes. `buildDiagnostics` is pure so a test can prove it.

import type { AppData, DatasetId, Settings } from '../domain/types';
import { countRecords } from '../data/backup';
import { localDate } from '../domain/dates';

export interface Problem {
  at: string;
  area: string;
  message: string;
}

/** Strips anything that could be record contents from an error message: quoted text and numbers. */
export function redact(message: string): string {
  return message
    .replace(/(["'“‘`])(?:(?!\1).)*\1|“[^”]*”|‘[^’]*’/g, '"…"')
    .replace(/\d+(?:[.,]\d+)*/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

const problems: Problem[] = [];

/** Remembers the last few problems (screens that failed, uncaught errors) for the diagnostics. */
export function recordProblem(area: string, error: unknown): void {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  problems.push({ at: new Date().toISOString(), area, message: redact(raw) });
  if (problems.length > 5) problems.shift();
}

export function recentProblems(): Problem[] {
  return [...problems];
}

export interface DiagnosticsInput {
  version: string;
  build: string;
  builtAt: string;
  channel: string;
  scanner: boolean;
  settings: Settings;
  dataset: DatasetId;
  storageKind: string;
  persistGranted: boolean | null;
  data: AppData;
  env: {
    userAgent: string;
    language: string;
    viewport: string;
    screen: string;
    installed: boolean;
    online: boolean;
    utcOffsetMinutes: number;
    darkScheme: boolean;
  };
  problems: Problem[];
  now: Date;
}

/** "items 13, sales 9, sourcing.trips 2": array lengths only, at the top level and one level down. */
export function recordCounts(data: AppData): string {
  return Object.entries(countRecords(data))
    .map(([key, n]) => `${key} ${n}`)
    .join(', ');
}

const offset = (minutes: number) => {
  // getTimezoneOffset() is minutes *behind* UTC.
  const m = -minutes;
  const sign = m >= 0 ? '+' : '-';
  const abs = Math.abs(m);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
};

export function buildDiagnostics(d: DiagnosticsInput): string {
  const s = d.settings;
  const backup = s.lastBackupAt ? localDate(s.lastBackupAt) : 'never';
  const lessonsDone = Object.keys(s.tutorial?.completed ?? {}).length;
  const lessonsSkipped = s.tutorial?.skipped?.length ?? 0;
  const lines = [
    'StockPilot diagnostics (no record contents: names, notes, prices and amounts are never included)',
    `App: version ${d.version}, build ${d.build}${d.builtAt ? ` (${localDate(d.builtAt)})` : ''}, ${d.channel}`,
    `AI scanner: ${d.scanner ? 'on' : 'off'}`,
    `Mode: ${s.mode}${s.mode === 'collector' ? `, sales tracking ${s.collectorSalesEnabled ? 'on' : 'off'}` : ''} · theme: ${s.theme} · currency: ${s.currency}`,
    `Open records: ${d.dataset} · storage: ${d.storageKind} · browser protection: ${d.persistGranted === null ? 'unknown' : d.persistGranted ? 'granted' : 'not granted'}`,
    `Last backup: ${backup}`,
    `Record counts: ${recordCounts(d.data)}`,
    `Learning Center: ${lessonsDone} done, ${lessonsSkipped} skipped, lesson running: ${s.tutorial?.active ? s.tutorial.active.lessonId : 'none'}`,
    `Browser: ${d.env.userAgent}`,
    `Language: ${d.env.language} · time zone: ${offset(d.env.utcOffsetMinutes)} · ${d.env.darkScheme ? 'dark' : 'light'} system theme`,
    `Screen: window ${d.env.viewport}, screen ${d.env.screen} · installed app: ${d.env.installed ? 'yes' : 'no'} · online: ${d.env.online ? 'yes' : 'no'}`,
    d.problems.length
      ? `Recent problems:\n${d.problems.map((p) => `  ${p.at} [${p.area}] ${p.message}`).join('\n')}`
      : 'Recent problems: none',
    `Copied: ${d.now.toISOString()}`,
  ];
  return lines.join('\n');
}
