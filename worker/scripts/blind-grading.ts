// Blind grading for the scanner model comparison (docs/AI_MODEL_COMPARISON.md).
//
// The expected answers are written before any model runs. The answers are graded without knowing
// which model gave them: each photo's answers are shuffled and shown as A, B, C, and the key that
// maps letters back to models is kept apart until the marks are in. Then `grade` applies the
// agreed rules and names the cheapest model that meets all of them.
//
// Pure functions only: no files, no network. compare-models.ts does the reading and writing.

export type Difficulty = 'clear' | 'moderate' | 'difficult';
export const DIFFICULTIES: readonly Difficulty[] = ['clear', 'moderate', 'difficult'];

export interface Expected {
  file: string;
  difficulty: Difficulty;
  answer: string;
}

/** One CSV line into cells (quotes may hold commas; "" is a quote). */
export function csvCells(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      cells.push(cell);
      cell = '';
    } else cell += c;
  }
  cells.push(cell);
  return cells.map((s) => s.trim());
}

/** `file,difficulty,expected answer` lines (a header line starting with "file" is skipped). */
export function parseExpected(text: string): { expected: Map<string, Expected>; problems: string[] } {
  const expected = new Map<string, Expected>();
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || (i === 0 && /^\s*"?file"?\s*,/i.test(line))) return;
    const [file = '', difficulty = '', ...rest] = csvCells(line);
    const answer = rest.join(', ').trim();
    const where = `line ${i + 1}`;
    if (!file) return problems.push(`${where}: no file name.`);
    if (!DIFFICULTIES.includes(difficulty.toLowerCase() as Difficulty)) return problems.push(`${where} (${file}): difficulty must be clear, moderate or difficult, not "${difficulty}".`);
    if (!answer) return problems.push(`${where} (${file}): no expected answer.`);
    if (expected.has(file)) return problems.push(`${where}: ${file} is listed twice.`);
    expected.set(file, { file, difficulty: difficulty.toLowerCase() as Difficulty, answer });
  });
  return { expected, problems };
}

/** What a paid run needs: every photo has an expected answer, and every expected answer a photo. */
export function checkExpectedCoversPhotos(expected: Map<string, Expected>, files: string[]): string[] {
  const problems = files.filter((f) => !expected.has(f)).map((f) => `${f} has no expected answer.`);
  const photos = new Set(files);
  for (const f of expected.keys()) if (!photos.has(f)) problems.push(`${f} is in the expected answers but isn’t a usable photo in the folder.`);
  return problems;
}

/** One answer as the grader sees it: a photo and a letter, never the model. */
export interface BlindAnswer {
  id: string;
  file: string;
  letter: string;
  model: string;
}

/** For each photo, the models in a random order, lettered A, B, C… `randomInt(n)` returns 0..n-1. */
export function blindAnswers(files: string[], models: string[], randomInt: (n: number) => number): BlindAnswer[] {
  return files.flatMap((file) => {
    const order = [...models];
    for (let i = order.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order.map((model, k) => {
      const letter = String.fromCharCode(65 + k);
      return { id: `${file}|${letter}`, file, letter, model };
    });
  });
}

/** The grader's mark for one answer. "unsure" = an honest "not sure" or a correct refusal (e.g. a mixed lot). */
export type Verdict = 'right' | 'unsure' | 'wrong';
export interface Mark {
  verdict: Verdict;
  /** States a brand, model, edition, size or condition the photo doesn't show, even if it happens to be right. */
  invented: boolean;
}

export interface ScanRow {
  file: string;
  model: string;
  /** false = no usable answer (API error, timeout, an answer that failed validation). */
  ok: boolean;
  seconds: number;
  costMicros: number;
}

/** The agreed bar, as fractions of each group (30 photos: 29 technical, 18 of 20, 8 of 10). */
export const RULES = {
  technical: { num: 29, den: 30 },
  clearRight: { num: 9, den: 10 },
  difficultHandled: { num: 8, den: 10 },
  preferredMedianSeconds: 6,
} as const;

const need = (total: number, rule: { num: number; den: number }) => Math.ceil((total * rule.num) / rule.den);

export interface ModelGrade {
  model: string;
  photos: number;
  technicalOk: number;
  technicalNeed: number;
  clearTotal: number;
  clearRight: number;
  clearUnsure: number;
  clearNeed: number;
  difficultTotal: number;
  difficultHandled: number;
  difficultNeed: number;
  wrong: number;
  invented: number;
  medianSeconds: number;
  /** Per successful scan; failed calls aren't averaged in as free. */
  avgCostMicros: number;
  qualifies: boolean;
  /** Why it doesn't qualify (empty when it does). */
  misses: string[];
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface GradeResult {
  models: ModelGrade[];
  /** The cheapest model meeting every rule, or null if none does. */
  winner: string | null;
  /** Answers that still need a mark (technical failures need none). */
  unmarked: string[];
}

/**
 * Applies the rules. A technical failure is never "right" or "handled". On a difficult photo, an
 * honest "unsure" or a correct refusal counts as handled; on a clear or moderate one only "right"
 * counts (an honest "unsure" still beats a wrong answer, and the table shows both).
 */
export function grade(key: BlindAnswer[], marks: Record<string, Mark>, rows: ScanRow[], expected: Map<string, Expected>): GradeResult {
  const row = (file: string, model: string) => rows.find((r) => r.file === file && r.model === model);
  const unmarked = key.filter((a) => row(a.file, a.model)?.ok && !marks[a.id]).map((a) => a.id);
  const models = [...new Set(key.map((a) => a.model))].map((model): ModelGrade => {
    const mine = key.filter((a) => a.model === model);
    const g = { technicalOk: 0, clearTotal: 0, clearRight: 0, clearUnsure: 0, difficultTotal: 0, difficultHandled: 0, wrong: 0, invented: 0 };
    const okRows: ScanRow[] = [];
    for (const a of mine) {
      const r = row(a.file, model);
      const ok = !!r?.ok;
      if (ok && r) {
        g.technicalOk++;
        okRows.push(r);
      }
      const m = ok ? marks[a.id] : undefined;
      const difficult = expected.get(a.file)?.difficulty === 'difficult';
      if (difficult) {
        g.difficultTotal++;
        if (m && m.verdict !== 'wrong') g.difficultHandled++;
      } else {
        g.clearTotal++;
        if (m?.verdict === 'right') g.clearRight++;
        if (m?.verdict === 'unsure') g.clearUnsure++;
      }
      if (m?.verdict === 'wrong') g.wrong++;
      if (m?.invented) g.invented++;
    }
    const photos = mine.length;
    const result = {
      model,
      photos,
      ...g,
      technicalNeed: need(photos, RULES.technical),
      clearNeed: need(g.clearTotal, RULES.clearRight),
      difficultNeed: need(g.difficultTotal, RULES.difficultHandled),
      medianSeconds: median(okRows.map((r) => r.seconds)),
      avgCostMicros: okRows.length ? okRows.reduce((s, r) => s + r.costMicros, 0) / okRows.length : 0,
    };
    const misses: string[] = [];
    if (result.technicalOk < result.technicalNeed) misses.push(`technical successes ${result.technicalOk} of ${photos} (needs ${result.technicalNeed})`);
    if (result.clearRight < result.clearNeed) misses.push(`clear or moderate photos right ${result.clearRight} of ${result.clearTotal} (needs ${result.clearNeed})`);
    if (result.difficultHandled < result.difficultNeed) misses.push(`difficult photos handled ${result.difficultHandled} of ${result.difficultTotal} (needs ${result.difficultNeed})`);
    if (result.invented > 0) misses.push(`${result.invented} answer(s) state a detail the photo doesn’t show (needs none)`);
    return { ...result, qualifies: misses.length === 0, misses };
  });
  const winner = unmarked.length
    ? null
    : (models.filter((m) => m.qualifies).sort((a, b) => a.avgCostMicros - b.avgCostMicros)[0]?.model ?? null);
  return { models, winner, unmarked };
}
