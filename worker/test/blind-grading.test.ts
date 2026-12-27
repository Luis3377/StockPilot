import { describe, expect, it } from 'vitest';
import { blindAnswers, checkExpectedCoversPhotos, csvCells, grade, parseExpected, type BlindAnswer, type Mark, type ScanRow } from '../scripts/blind-grading';
import { gradingPage, type Photo, type Row } from '../scripts/compare-models';

// Everything here is offline: made-up photos, answers and costs. Nothing calls the API.
const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'];

describe('expected answers, written before the run', () => {
  it('reads file, difficulty and answer, with commas and quotes in the answer, skipping a header', () => {
    const { expected, problems } = parseExpected('file,difficulty,expected\nIMG_1.jpg,clear,"Nike Air Max 90, white, size 10"\nIMG_2.jpg,Difficult,"A mixed lot: should decline or say ""several items"""\n');
    expect(problems).toEqual([]);
    expect(expected.get('IMG_1.jpg')).toEqual({ file: 'IMG_1.jpg', difficulty: 'clear', answer: 'Nike Air Max 90, white, size 10' });
    expect(expected.get('IMG_2.jpg')?.answer).toBe('A mixed lot: should decline or say "several items"');
    expect(csvCells('a, "b, c" ,d')).toEqual(['a', 'b, c', 'd']);
  });

  it('names every problem: unknown difficulty, no answer, duplicates', () => {
    const { problems } = parseExpected('a.jpg,easy,x\nb.jpg,clear,\na.jpg,clear,y\nc.jpg,clear,z\nc.jpg,moderate,w');
    expect(problems).toHaveLength(3);
    expect(problems.join(' ')).toMatch(/clear, moderate or difficult.*no expected answer.*listed twice/);
  });

  it('a paid run needs exactly one expected answer per photo', () => {
    const { expected } = parseExpected('a.jpg,clear,x\nz.jpg,clear,y');
    expect(checkExpectedCoversPhotos(expected, ['a.jpg', 'b.jpg'])).toEqual(['b.jpg has no expected answer.', 'z.jpg is in the expected answers but isn’t a usable photo in the folder.']);
  });
});

describe('blinding', () => {
  it('gives every photo one answer per model, lettered A, B, C, in a shuffled order', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    const key = blindAnswers(['p1.jpg', 'p2.jpg', 'p3.jpg', 'p4.jpg'], MODELS, random);
    expect(key).toHaveLength(12);
    for (const f of ['p1.jpg', 'p2.jpg', 'p3.jpg', 'p4.jpg']) {
      const mine = key.filter((a) => a.file === f);
      expect(mine.map((a) => a.letter)).toEqual(['A', 'B', 'C']);
      expect(new Set(mine.map((a) => a.model)).size).toBe(3);
      expect(mine.every((a) => a.id === `${f}|${a.letter}` && !a.id.includes('claude'))).toBe(true);
    }
    // Not the same order on every photo (or "A" would always be the same model).
    expect(new Set(key.filter((a) => a.letter === 'A').map((a) => a.model)).size).toBeGreaterThan(1);
  });

  it('the grading page shows the expected answer but no model name, time, token count or cost', () => {
    const photos = ['p1.jpg', 'p2.jpg'].map((file): Photo => ({ file, path: `/photos/${file}`, mediaType: 'image/jpeg', data: '', size: null, label: null }));
    const answer = (name: string) => ({ status: 'identified' as const, name, brand: 'Acme', model: null, category: 'Tools', description: null, condition: 'good' as const, conditionNotes: null, confidence: 'high' as const, notes: null });
    const rows: Row[] = photos.flatMap((photo) =>
      MODELS.map((model, i): Row => ({
        photo,
        model: model as Row['model'],
        ms: 4321 + i,
        outcome: i === 2 && photo.file === 'p2.jpg'
          ? { kind: 'error', error: 'timeout', usage: null, costMicros: 0, mayBeBilled: true, detail: 'took too long' } as Row['outcome']
          : { kind: 'ok', result: answer(`Drill ${i}`), usage: { inputTokens: 1234, outputTokens: 210, cacheReadTokens: 0, cacheWriteTokens: 0 }, costMicros: 5678 } as Row['outcome'],
      })),
    );
    const key = blindAnswers(photos.map((p) => p.file), MODELS, () => 0);
    const { expected } = parseExpected('p1.jpg,clear,An Acme cordless drill\np2.jpg,difficult,A mixed lot: should decline');
    const html = gradingPage(rows, photos, key, expected, 'run123', '/out');
    expect(html).toContain('An Acme cordless drill');
    expect(html).toContain('Expected (difficult):');
    expect(html).toContain('No answer (technical failure');
    expect(html).toMatch(/Answer A[\s\S]*Answer B[\s\S]*Answer C/);
    for (const leak of ['claude', 'Haiku', 'Sonnet', 'Opus', '4.3 s', '4321', '1234', '5678', '$0.0', 'took too long', 'timeout']) expect(html, leak).not.toContain(leak);
  });
});

describe('grading against the agreed rules', () => {
  // 30 photos: 20 clear or moderate, 10 difficult, as in the plan.
  const files = Array.from({ length: 30 }, (_, i) => `p${String(i + 1).padStart(2, '0')}.jpg`);
  const { expected } = parseExpected(files.map((f, i) => `${f},${i < 12 ? 'clear' : i < 20 ? 'moderate' : 'difficult'},x`).join('\n'));
  const key: BlindAnswer[] = files.flatMap((file) => ['cheap', 'mid', 'dear'].map((model, k) => ({ id: `${file}|${'ABC'[k]}`, file, letter: 'ABC'[k], model })));
  const cost = { cheap: 200, mid: 4000, dear: 8000 } as Record<string, number>;
  const rows = (fail: Record<string, number> = {}): ScanRow[] =>
    key.map((a) => ({ file: a.file, model: a.model, ok: !(files.indexOf(a.file) < (fail[a.model] ?? 0)), seconds: 3 + files.indexOf(a.file) / 10, costMicros: cost[a.model] }));
  /** Marks: `wrongClear` clear/moderate photos wrong, `unsureClear` unsure, `wrongDifficult` difficult ones wrong, `invented` answers with a made-up detail. */
  const marks = (plan: Record<string, { wrongClear?: number; unsureClear?: number; wrongDifficult?: number; invented?: number }>): Record<string, Mark> => {
    const out: Record<string, Mark> = {};
    for (const a of key) {
      const p = plan[a.model] ?? {};
      const i = files.indexOf(a.file);
      const difficult = i >= 20;
      const verdict = difficult ? (i - 20 < (p.wrongDifficult ?? 0) ? 'wrong' : i % 2 ? 'unsure' : 'right') : i < (p.wrongClear ?? 0) ? 'wrong' : i < (p.wrongClear ?? 0) + (p.unsureClear ?? 0) ? 'unsure' : 'right';
      out[a.id] = { verdict, invented: i >= 30 - (p.invented ?? 0) };
    }
    return out;
  };

  it('the cheapest model meeting every rule wins, even when a dearer one scores higher', () => {
    const r = grade(key, marks({ cheap: { wrongClear: 2, wrongDifficult: 2 }, mid: {}, dear: {} }), rows(), expected);
    expect(r.models.find((m) => m.model === 'cheap')).toMatchObject({ clearRight: 18, clearNeed: 18, difficultHandled: 8, difficultNeed: 8, technicalNeed: 29, qualifies: true });
    expect(r.winner).toBe('cheap');
  });

  it('one answer short on clear photos, or on difficult ones, disqualifies', () => {
    expect(grade(key, marks({ cheap: { wrongClear: 3 } }), rows(), expected).winner).toBe('mid');
    expect(grade(key, marks({ cheap: { wrongDifficult: 3 } }), rows(), expected).winner).toBe('mid');
  });

  it('an honest "not sure" counts on a difficult photo but not on a clear one, and still beats a wrong answer', () => {
    const r = grade(key, marks({ cheap: { unsureClear: 3 } }), rows(), expected);
    const cheap = r.models.find((m) => m.model === 'cheap')!;
    expect(cheap).toMatchObject({ clearRight: 17, clearUnsure: 3, wrong: 0, qualifies: false });
    expect(cheap.misses[0]).toMatch(/clear or moderate photos right 17 of 20 \(needs 18\)/);
    // Half the difficult photos are marked "unsure" in every plan, and they count as handled.
    expect(r.models.find((m) => m.model === 'mid')).toMatchObject({ difficultHandled: 10, qualifies: true });
  });

  it('a single invented detail disqualifies, however accurate the rest', () => {
    const r = grade(key, marks({ cheap: { invented: 1 } }), rows(), expected);
    expect(r.models.find((m) => m.model === 'cheap')).toMatchObject({ invented: 1, qualifies: false });
    expect(r.winner).toBe('mid');
  });

  it('technical failures: one of 30 is allowed, two are not; a failure is never "right"', () => {
    expect(grade(key, marks({}), rows({ cheap: 1 }), expected).winner).toBe('cheap');
    const r = grade(key, marks({}), rows({ cheap: 2 }), expected);
    expect(r.models.find((m) => m.model === 'cheap')).toMatchObject({ technicalOk: 28, clearRight: 18, qualifies: false });
    expect(r.winner).toBe('mid');
  });

  it('no winner when no model meets the bar, or while answers are unmarked', () => {
    expect(grade(key, marks({ cheap: { invented: 1 }, mid: { wrongClear: 3 }, dear: { wrongDifficult: 5 } }), rows(), expected).winner).toBeNull();
    const some = marks({});
    delete some['p05.jpg|B'];
    const r = grade(key, some, rows(), expected);
    expect(r.unmarked).toEqual(['p05.jpg|B']);
    expect(r.winner).toBeNull();
  });

  it('reports the median time and the average cost per successful scan', () => {
    const cheap = grade(key, marks({}), rows({ cheap: 1 }), expected).models.find((m) => m.model === 'cheap')!;
    expect(cheap.avgCostMicros).toBe(200);
    expect(cheap.medianSeconds).toBeCloseTo(4.5, 5);
  });
});
