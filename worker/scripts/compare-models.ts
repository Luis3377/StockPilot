// Compares Claude Haiku 5.5, Sonnet 5.6 and Opus 5.6 on your own product photos, using exactly
// the prompt, schema, settings and validation the scanner uses in production.
//
// THIS CALLS THE REAL ANTHROPIC API AND COSTS MONEY. Without --confirm-cost it only prints the
// plan and the worst-case cost. See docs/AI_SCANNER.md → "Choosing the model".
//
//   npx tsx scripts/compare-models.ts --photos ~/scanner-photos                     (dry run, free)
//   ANTHROPIC_API_KEY=… npx tsx scripts/compare-models.ts --photos ~/scanner-photos --confirm-cost
//
// Options:
//   --photos <dir>        folder of .jpg/.jpeg/.png/.webp photos (required)
//   --models a,b,c        any of haiku, sonnet, opus (default: all three), or a full model ID
//                         from src/config.ts, e.g. claude-sonnet-5-5
//   --effort low|medium|high   (default: low, same as the scanner)
//   --labels <file.csv>   optional "file,what it really is" lines, shown next to each photo
//   --expected <file.csv> blind grading (docs/AI_MODEL_COMPARISON.md): "file,difficulty,expected
//                         answer" lines written BEFORE the run; difficulty is clear, moderate or
//                         difficult. A paid run then needs one line for every photo, and writes
//                         grading.html (answers as A, B, C, no model names, times or costs) with
//                         everything that names a model in sealed/, to open only after grading.
//   --out <dir>           where to write results (default: compare-results-<time>)
//   --max-usd <n>         refuse to start if the worst case is above this (default: 5)
//   --confirm-cost        actually call the API
//
// After blind grading (free, no API):
//   npx tsx scripts/compare-models.ts --grade compare-results-… --marks marks.json

import { createHash, randomBytes, randomInt } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { RULES, blindAnswers, checkExpectedCoversPhotos, grade, parseExpected, type BlindAnswer, type Expected, type Mark, type ScanRow } from './blind-grading';
import { analyzeImage, createClient, type AiOutcome } from '../src/claude';
import { MAX_IMAGE_BYTES, MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS, MODELS, worstCaseMicros, type Effort, type ScanModel } from '../src/config';
import { checkImage, type ImageMediaType } from '../src/image';

const SHORT: Record<string, ScanModel> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' };
/** The app resizes photos to this before sending them. */
const APP_MAX_SIDE = 1600;

interface Args {
  photos: string;
  models: ScanModel[];
  effort: Effort;
  labels: string | null;
  expected: string | null;
  out: string;
  maxUsd: number;
  confirm: boolean;
}

function usage(message: string): never {
  console.error(
    `${message}\n\nUsage: npx tsx scripts/compare-models.ts --photos <dir> [--models haiku,sonnet,opus] [--effort low] [--labels labels.csv | --expected expected.csv] [--max-usd 5] [--confirm-cost]\n` +
      `       npx tsx scripts/compare-models.ts --grade <results dir> --marks <marks.json>`,
  );
  process.exit(2);
}

function parseArgs(argv: string[]): Args {
  const get = (name: string) => {
    const i = argv.indexOf(name);
    if (i === -1) return null;
    const v = argv[i + 1];
    if (!v || v.startsWith('--')) usage(`${name} needs a value.`);
    return v;
  };
  const photos = get('--photos') ?? usage('Missing --photos <dir>.');
  const models = (get('--models') ?? 'haiku,sonnet,opus').split(',').map((m) => {
    const key = m.trim().toLowerCase();
    const id = SHORT[key] ?? (key in MODELS ? (key as ScanModel) : null);
    return id ?? usage(`Unknown model "${m}". Use haiku, sonnet or opus.`);
  });
  const effort = (get('--effort') ?? 'low') as Effort;
  if (!['low', 'medium', 'high'].includes(effort)) usage('--effort must be low, medium or high.');
  const maxUsd = Number(get('--max-usd') ?? 5);
  if (!(maxUsd > 0)) usage('--max-usd must be a positive number.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const labels = get('--labels');
  const expected = get('--expected');
  if (labels && expected) usage('Use --labels or --expected, not both (the expected answers are shown while grading).');
  return {
    photos: resolve(photos),
    models: [...new Set(models)],
    effort,
    labels,
    expected: expected && resolve(expected),
    out: resolve(get('--out') ?? `compare-results-${stamp}`),
    maxUsd,
    confirm: argv.includes('--confirm-cost'),
  };
}

export interface Photo {
  file: string;
  path: string;
  mediaType: ImageMediaType;
  data: string;
  size: { w: number; h: number } | null;
  label: string | null;
}

function loadLabels(file: string | null): Map<string, string> {
  const labels = new Map<string, string>();
  if (!file) return labels;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const comma = line.indexOf(',');
    if (comma > 0) labels.set(line.slice(0, comma).trim(), line.slice(comma + 1).trim().replace(/^"|"$/g, ''));
  }
  return labels;
}

function loadPhotos(dir: string, labels: Map<string, string>): Photo[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) usage(`${dir} isn't a folder.`);
  const photos: Photo[] = [];
  for (const file of readdirSync(dir).sort()) {
    const stat = statSync(join(dir, file));
    if (file.startsWith('.') || !stat.isFile()) continue;
    const looksLikePhoto = /\.(jpe?g|png|webp|heic|heif)$/i.test(file);
    if (stat.size > MAX_IMAGE_BYTES) {
      if (looksLikePhoto) console.warn(`  skip ${file}: ${(stat.size / 1048576).toFixed(1)} MB is over the scanner's 4 MB limit. Resize it to ${APP_MAX_SIDE}px (see docs).`);
      continue;
    }
    const bytes = readFileSync(join(dir, file));
    // The file's contents decide, not its name (macOS `sips` keeps .HEIC names on converted JPEGs).
    const check = checkImage({ image: bytes.toString('base64') });
    if (!check.ok) {
      if (/\.(heic|heif)$/i.test(file)) console.warn(`  skip ${file}: HEIC isn't supported by the API; convert it to JPEG (see docs).`);
      else if (looksLikePhoto) console.warn(`  skip ${file}: ${check.message}`);
      continue;
    }
    photos.push({
      file,
      path: join(dir, file),
      mediaType: check.mediaType,
      data: check.data,
      size: { w: check.width, h: check.height },
      label: labels.get(file) ?? labels.get(basename(file, extname(file))) ?? null,
    });
  }
  return photos;
}

export interface Row {
  photo: Photo;
  model: ScanModel;
  ms: number;
  outcome: AiOutcome;
}

const usd = (micros: number) => micros / 1e6;
const money = (micros: number, digits = 4) => `$${usd(micros).toFixed(digits)}`;
const median = (xs: number[]) => percentile(xs, 0.5);
function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
}
const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function summarize(rows: Row[], models: ScanModel[]): string {
  const lines = [
    '| Model | Scans | Identified | Partial | Unrecognized | Errors | Median time | 90th pct time | Avg input tokens | Avg output tokens | Avg cost / scan | Cost per 1,000 scans | Scans per $10 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const model of models) {
    const mine = rows.filter((r) => r.model === model);
    const ok = mine.filter((r): r is Row & { outcome: Extract<AiOutcome, { kind: 'ok' }> } => r.outcome.kind === 'ok');
    const count = (s: string) => ok.filter((r) => r.outcome.result.status === s).length;
    const times = ok.map((r) => r.ms);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    // Per successful scan: failed calls are listed under Errors, not averaged in as free.
    const cost = avg(ok.map((r) => r.outcome.costMicros));
    lines.push(
      `| ${MODELS[model].label} | ${mine.length} | ${count('identified')} | ${count('partial')} | ${count('unrecognized')} | ${mine.length - ok.length} | ${(median(times) / 1000).toFixed(1)} s | ${(percentile(times, 0.9) / 1000).toFixed(1)} s | ${Math.round(avg(ok.map((r) => r.outcome.usage.inputTokens)))} | ${Math.round(avg(ok.map((r) => r.outcome.usage.outputTokens)))} | ${money(cost)} | ${money(cost * 1000, 2)} | ${cost > 0 ? Math.floor(10e6 / cost).toLocaleString('en-US') : '—'} |`,
    );
  }
  return lines.join('\n');
}

function reviewPage(rows: Row[], photos: Photo[], models: ScanModel[], outDir: string, summary: string): string {
  const cards = photos
    .map((p, pi) => {
      const answers = models
        .map((m) => {
          const r = rows.find((x) => x.photo === p && x.model === m);
          if (!r) return `<div class="ans"><h4>${esc(MODELS[m].label)}</h4><p class="muted">not run</p></div>`;
          const o = r.outcome;
          const body =
            o.kind === 'ok'
              ? `<p class="st ${o.result.status}">${esc(o.result.status)} · ${esc(o.result.confidence)} confidence</p>
                 <dl>${[
                   ['Name', o.result.name],
                   ['Brand', o.result.brand],
                   ['Model', o.result.model],
                   ['Category', o.result.category],
                   ['Condition', o.result.condition === 'unknown' ? null : o.result.condition],
                   ['Description', o.result.description],
                   ['Condition notes', o.result.conditionNotes],
                   ['Notes', o.result.notes],
                 ]
                   .filter(([, v]) => v)
                   .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
                   .join('')}</dl>`
              : `<p class="st error">error: ${esc(o.error)} (${esc(o.detail)})</p>`;
          const name = `p${pi}-${m}`;
          return `<div class="ans"><h4>${esc(MODELS[m].label)}</h4>${body}
            <p class="muted">${(r.ms / 1000).toFixed(1)} s · ${o.usage ? `${o.usage.inputTokens} in / ${o.usage.outputTokens} out · ` : ''}${money(o.costMicros)}</p>
            <div class="score" data-model="${esc(m)}" data-photo="${esc(p.file)}">
              ${['right', 'partly', 'wrong'].map((v) => `<label><input type="radio" name="${esc(name)}" value="${v}"> ${v}</label>`).join(' ')}
            </div></div>`;
        })
        .join('');
      return `<section class="photo"><figure><img src="${esc(relative(outDir, p.path).split('\\').join('/'))}" alt="${esc(p.file)}"><figcaption>${esc(p.file)}${p.label ? `<br><strong>Really: ${esc(p.label)}</strong>` : ''}</figcaption></figure><div class="answers">${answers}</div></section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scanner model comparison</title>
<style>
  body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:16px;background:#f6f5f2;color:#1d1d1f}
  h1{font-size:20px;margin:0 0 4px} h4{margin:0 0 4px;font-size:13px}
  table{border-collapse:collapse;background:#fff;margin:8px 0 16px;font-size:13px} td,th{border:1px solid #ddd;padding:4px 8px;text-align:left}
  .photo{display:grid;grid-template-columns:220px 1fr;gap:12px;background:#fff;border:1px solid #e3e1dc;border-radius:12px;padding:12px;margin:12px 0}
  @media (max-width:700px){.photo{grid-template-columns:1fr}}
  figure{margin:0} img{width:100%;border-radius:8px} figcaption{font-size:12px;color:#555;margin-top:4px;word-break:break-all}
  .answers{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
  .ans{border:1px solid #eee;border-radius:8px;padding:8px} dl{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;margin:4px 0} dt{color:#666} dd{margin:0}
  .muted{color:#777;font-size:12px;margin:4px 0} .st{font-weight:600;margin:0} .identified{color:#1a7f37} .partial{color:#9a6700} .unrecognized,.error{color:#b42318}
  .score label{margin-right:6px;font-size:12px} pre{background:#fff;padding:8px;overflow:auto}
</style></head><body>
<h1>Scanner model comparison</h1>
<p class="muted">Mark each answer right, partly or wrong. Your marks stay in this browser and the tally updates as you go.</p>
<table id="tally"></table>
<details><summary>Speed, tokens and cost</summary><pre>${esc(summary)}</pre></details>
${cards}
<script>
  const KEY = 'scanner-compare:' + ${JSON.stringify(basename(outDir))};
  let marks = {}; try { marks = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  const models = ${JSON.stringify(models.map((m) => [m, MODELS[m].label]))};
  document.querySelectorAll('.score').forEach((el) => {
    const id = el.dataset.photo + '|' + el.dataset.model;
    el.querySelectorAll('input').forEach((input) => {
      input.checked = marks[id] === input.value;
      input.addEventListener('change', () => { marks[id] = input.value; try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch {} tally(); });
    });
  });
  function tally() {
    const rows = models.map(([id, label]) => {
      const v = Object.entries(marks).filter(([k]) => k.endsWith('|' + id)).map(([, x]) => x);
      const n = (x) => v.filter((y) => y === x).length;
      const scored = v.length, score = scored ? Math.round(((n('right') + n('partly') / 2) / scored) * 100) + '%' : '—';
      return '<tr><td>' + label + '</td><td>' + n('right') + '</td><td>' + n('partly') + '</td><td>' + n('wrong') + '</td><td>' + score + '</td></tr>';
    });
    document.getElementById('tally').innerHTML = '<tr><th>Model</th><th>Right</th><th>Partly</th><th>Wrong</th><th>Accuracy (partly = ½)</th></tr>' + rows.join('');
  }
  tally();
</script>
</body></html>`;
}

/** The page a grader uses: answers as A, B, C in a shuffled order, with no model names, times, tokens or costs. */
export function gradingPage(rows: Row[], photos: Photo[], key: BlindAnswer[], expected: Map<string, Expected>, runId: string, outDir: string): string {
  const cards = photos
    .map((p) => {
      const exp = expected.get(p.file);
      const answers = key
        .filter((a) => a.file === p.file)
        .map((a) => {
          const o = rows.find((r) => r.photo === p && r.model === a.model)?.outcome;
          const body =
            o?.kind === 'ok'
              ? `<p class="st">${esc(o.result.status)} · ${esc(o.result.confidence)} confidence</p><dl>${[
                  ['Name', o.result.name],
                  ['Brand', o.result.brand],
                  ['Model', o.result.model],
                  ['Category', o.result.category],
                  ['Condition', o.result.condition === 'unknown' ? null : o.result.condition],
                  ['Description', o.result.description],
                  ['Condition notes', o.result.conditionNotes],
                  ['Notes', o.result.notes],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
                  .join('')}</dl>
                <fieldset class="score" data-id="${esc(a.id)}"><legend>Answer ${esc(a.letter)}</legend>
                  ${[['right', 'Right'], ['unsure', 'Honest “not sure”, or correctly declined'], ['wrong', 'Wrong']].map(([v, label]) => `<label><input type="radio" name="${esc(a.id)}" value="${v}"> ${label}</label>`).join('')}
                  <label class="inv"><input type="checkbox" value="invented"> States a brand, model, edition, size or condition the photo doesn’t show</label>
                </fieldset>`
              : '<p class="st error">No answer (technical failure; counted automatically, nothing to mark)</p>';
          return `<div class="ans"><h4>Answer ${esc(a.letter)}</h4>${body}</div>`;
        })
        .join('');
      return `<section class="photo"><figure><img src="${esc(relative(outDir, p.path).split('\\').join('/'))}" alt="${esc(p.file)}"><figcaption>${esc(p.file)}<br><strong>Expected (${esc(exp?.difficulty ?? '?')}):</strong> ${esc(exp?.answer ?? '')}</figcaption></figure><div class="answers">${answers}</div></section>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scanner comparison: blind grading</title>
<style>
  body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:16px;background:#f6f5f2;color:#1d1d1f}
  h1{font-size:20px;margin:0 0 4px} h4{margin:0 0 4px;font-size:13px}
  .bar{position:sticky;top:0;background:#f6f5f2;padding:8px 0;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
  .photo{display:grid;grid-template-columns:240px 1fr;gap:12px;background:#fff;border:1px solid #e3e1dc;border-radius:12px;padding:12px;margin:12px 0}
  @media (max-width:700px){.photo{grid-template-columns:1fr}}
  figure{margin:0} img{width:100%;border-radius:8px} figcaption{font-size:13px;color:#333;margin-top:4px;word-break:break-word}
  .answers{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
  .ans{border:1px solid #eee;border-radius:8px;padding:8px} dl{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;margin:4px 0} dt{color:#666} dd{margin:0}
  .st{font-weight:600;margin:0} .error{color:#b42318} fieldset{border:0;padding:0;margin:6px 0 0} legend{position:absolute;left:-9999px}
  .score label{display:block;font-size:13px;margin:2px 0} .inv{margin-top:6px!important;color:#8a2c0d}
</style></head><body>
<h1>Scanner comparison: blind grading</h1>
<p>Grade each answer against the expected answer written before the run. Which model gave which answer is in <code>sealed/key.json</code>: don’t open anything in <code>sealed/</code> until you’ve downloaded your marks. Your marks stay in this browser until then.</p>
<div class="bar"><span id="count"></span><button type="button" id="download">Download my marks</button></div>
${cards}
<script>
  const RUN = ${JSON.stringify(runId)};
  const KEY = 'scanner-blind:' + RUN;
  let marks = {}; try { marks = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  const boxes = [...document.querySelectorAll('.score')];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch {} count(); };
  boxes.forEach((box) => {
    const id = box.dataset.id;
    const m = marks[id];
    box.querySelectorAll('input[type=radio]').forEach((r) => {
      r.checked = !!m && m.verdict === r.value;
      r.addEventListener('change', () => { marks[id] = { verdict: r.value, invented: (marks[id] && marks[id].invented) || false }; save(); });
    });
    const inv = box.querySelector('input[type=checkbox]');
    inv.checked = !!(m && m.invented);
    inv.addEventListener('change', () => { marks[id] = { verdict: (marks[id] && marks[id].verdict) || null, invented: inv.checked }; save(); });
  });
  function count() {
    const done = boxes.filter((b) => marks[b.dataset.id] && marks[b.dataset.id].verdict).length;
    document.getElementById('count').textContent = done + ' of ' + boxes.length + ' answers marked';
  }
  document.getElementById('download').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ run: RUN, marks }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'marks.json'; a.click();
  });
  count();
</script>
</body></html>`;
}

/** The free step after grading: joins the marks with the sealed key and applies the rules. */
function runGrade(argv: string[]) {
  const get = (name: string) => {
    const i = argv.indexOf(name);
    const v = i === -1 ? null : argv[i + 1];
    return v && !v.startsWith('--') ? v : null;
  };
  const dir = resolve(get('--grade') ?? usage('--grade needs the results folder.'));
  const marksFile = get('--marks') ?? usage('--grade needs --marks <marks.json> (downloaded from grading.html).');
  const sealed = join(dir, 'sealed');
  for (const f of [join(sealed, 'key.json'), join(sealed, 'results.json'), join(dir, 'expected.csv')]) if (!existsSync(f)) usage(`${f} is missing: is ${dir} a blind run's results folder?`);
  const key = JSON.parse(readFileSync(join(sealed, 'key.json'), 'utf8')) as { run: string; answers: BlindAnswer[] };
  const marks = JSON.parse(readFileSync(marksFile, 'utf8')) as { run: string; marks: Record<string, Mark> };
  if (marks.run !== key.run) usage('These marks are from another run (their run id differs from the results folder’s).');
  const rows = JSON.parse(readFileSync(join(sealed, 'results.json'), 'utf8')) as ScanRow[];
  const { expected } = parseExpected(readFileSync(join(dir, 'expected.csv'), 'utf8'));
  const result = grade(key.answers, marks.marks, rows, expected);
  if (result.unmarked.length) usage(`${result.unmarked.length} answer(s) have no mark yet (e.g. ${result.unmarked[0]}). Finish grading.html and download the marks again.`);
  const label = (m: string) => (m in MODELS ? MODELS[m as ScanModel].label : m);
  const lines = [
    '| Model | Technical | Clear/moderate right | (honest unsure) | Difficult handled | Wrong | Invented details | Median time | Avg cost / scan | Meets the bar |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...result.models.map(
      (m) =>
        `| ${label(m.model)} | ${m.technicalOk}/${m.photos} (≥${m.technicalNeed}) | ${m.clearRight}/${m.clearTotal} (≥${m.clearNeed}) | ${m.clearUnsure} | ${m.difficultHandled}/${m.difficultTotal} (≥${m.difficultNeed}) | ${m.wrong} | ${m.invented} (0) | ${m.medianSeconds.toFixed(1)} s${m.medianSeconds >= RULES.preferredMedianSeconds ? ' (over the preferred 6 s)' : ''} | ${money(m.avgCostMicros)} | ${m.qualifies ? 'yes' : `no: ${m.misses.join('; ')}`} |`,
    ),
  ];
  const verdict = result.winner
    ? `Cheapest model that meets every rule: **${label(result.winner)}**. Preliminary: ${new Set(key.answers.map((a) => a.file)).size} photos is a small sample.`
    : 'No model meets every rule. Don’t choose one from this run; see docs/AI_MODEL_COMPARISON.md.';
  const text = `# Scanner comparison: blind grading result\n\n${lines.join('\n')}\n\n${verdict}\n`;
  writeFileSync(join(dir, 'grade.md'), text);
  console.log(`\n${text}\nWritten to ${join(dir, 'grade.md')}.`);
}

async function main() {
  if (process.argv.includes('--grade')) return runGrade(process.argv.slice(2));
  const args = parseArgs(process.argv.slice(2));
  const photos = loadPhotos(args.photos, loadLabels(args.labels));
  if (!photos.length) usage(`No usable photos in ${args.photos}.`);
  let expected: Map<string, Expected> | null = null;
  if (args.expected) {
    if (!existsSync(args.expected)) usage(`${args.expected} doesn't exist.`);
    const parsed = parseExpected(readFileSync(args.expected, 'utf8'));
    const problems = [...parsed.problems, ...checkExpectedCoversPhotos(parsed.expected, photos.map((p) => p.file))];
    const by = (d: string) => [...parsed.expected.values()].filter((e) => e.difficulty === d).length;
    console.log(`Expected answers: ${parsed.expected.size} (clear ${by('clear')}, moderate ${by('moderate')}, difficult ${by('difficult')}).`);
    if (problems.length) {
      console.log(problems.map((p) => `  - ${p}`).join('\n'));
      if (args.confirm) usage('Fix the expected answers first: a blind run needs exactly one for every photo, written before the run.');
    }
    expected = parsed.expected;
    for (const p of photos) p.label = expected.get(p.file)?.answer ?? null;
  }

  const worst = photos.length * args.models.reduce((sum, m) => sum + worstCaseMicros(m), 0);
  const big = photos.filter((p) => p.size && Math.max(p.size.w, p.size.h) > APP_MAX_SIDE);
  console.log(`\n${photos.length} photos × ${args.models.length} models (${args.models.map((m) => MODELS[m].label).join(', ')}), effort ${args.effort}`);
  console.log(`Worst-case cost: ${money(worst, 2)} (typical is a fraction of this). Limit: $${args.maxUsd.toFixed(2)}.`);
  if (big.length) {
    console.log(`Note: ${big.length} photo(s) are larger than the ${APP_MAX_SIDE}px the app sends, so they cost more here than they would in the app. Resize them for a fair cost comparison.`);
  }
  if (usd(worst) > args.maxUsd) usage(`The worst case is above --max-usd ${args.maxUsd}. Use fewer photos or models, or raise --max-usd.`);
  if (!args.confirm) {
    console.log('\nDry run: nothing was sent. Add --confirm-cost to call the API (this is billed to your Anthropic account).');
    return;
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) usage('Set ANTHROPIC_API_KEY for this run (it is not stored anywhere).');

  mkdirSync(args.out, { recursive: true });
  // Blind: everything that names a model goes in sealed/, opened only after grading.
  const sealed = expected ? join(args.out, 'sealed') : args.out;
  mkdirSync(sealed, { recursive: true });
  let expectedHash = '';
  if (expected && args.expected) {
    // Fixed before the first call: the copy and its fingerprint show the answers weren't edited afterwards.
    const text = readFileSync(args.expected);
    expectedHash = createHash('sha256').update(text).digest('hex');
    writeFileSync(join(args.out, 'expected.csv'), text);
    writeFileSync(join(args.out, 'expected.sha256'), `${expectedHash}  expected.csv  (${new Date().toISOString()}, before the first API call)\n`);
  }
  const csvPath = join(sealed, 'results.csv');
  const header = ['file', 'really', 'model', 'status', 'name', 'brand', 'model_number', 'category', 'condition', 'confidence', 'description', 'condition_notes', 'notes', 'error', 'seconds', 'input_tokens', 'output_tokens', 'cost_usd'];
  writeFileSync(csvPath, header.join(',') + '\n');

  const client = createClient(apiKey, process.env.ANTHROPIC_BASE_URL || null);
  const rows: Row[] = [];
  let spent = 0;
  for (const [i, photo] of photos.entries()) {
    // Rotate the order so no model always goes first.
    const order = args.models.map((_, k) => args.models[(k + i) % args.models.length]);
    for (const model of order) {
      const start = performance.now();
      const outcome = await analyzeImage(client, { model, effort: args.effort, mediaType: photo.mediaType, data: photo.data });
      const ms = performance.now() - start;
      rows.push({ photo, model, ms, outcome });
      spent += outcome.costMicros;
      const r = outcome.kind === 'ok' ? outcome.result : null;
      appendFileSync(
        csvPath,
        [
          photo.file,
          photo.label,
          MODELS[model].label,
          r?.status ?? 'error',
          r?.name,
          r?.brand,
          r?.model,
          r?.category,
          r?.condition,
          r?.confidence,
          r?.description,
          r?.conditionNotes,
          r?.notes,
          outcome.kind === 'error' ? `${outcome.error}: ${outcome.detail}${outcome.mayBeBilled ? ' (may have been billed; the scanner would charge the worst case)' : ''}` : '',
          (ms / 1000).toFixed(2),
          outcome.usage?.inputTokens ?? '',
          outcome.usage?.outputTokens ?? '',
          usd(outcome.costMicros).toFixed(6),
        ]
          .map(csvCell)
          .join(',') + '\n',
      );
      if (!expected) console.log(`  [${i + 1}/${photos.length}] ${photo.file} · ${MODELS[model].label}: ${r ? `${r.status} "${r.name ?? '—'}"` : `error (${outcome.kind === 'error' ? outcome.error : ''})`} · ${(ms / 1000).toFixed(1)} s · ${money(outcome.costMicros)}`);
    }
    // Blind: progress without answers or models, so whoever runs it can still grade blind.
    if (expected) console.log(`  [${i + 1}/${photos.length}] ${photo.file}: done · spent so far ${money(spent, 2)}`);
  }

  // Check the scanner's per-scan reservation against what the API actually reported.
  const used = rows.flatMap((r) => (r.outcome.usage ? [r.outcome.usage] : []));
  const maxIn = Math.max(0, ...used.map((u) => u.inputTokens + u.cacheWriteTokens));
  const maxOut = Math.max(0, ...used.map((u) => u.outputTokens));
  const tokenCheck =
    `Largest scan: ${maxIn} input tokens (reserved for: ${MAX_INPUT_TOKENS}), ${maxOut} output tokens (cap: ${MAX_OUTPUT_TOKENS}). ` +
    (maxIn > MAX_INPUT_TOKENS * 0.9
      ? 'WARNING: input is close to or above the reservation. Raise REQUEST_OVERHEAD_TOKENS in worker/src/config.ts before testing with real users.'
      : 'The reservation covers real usage.');
  const summary = `${summarize(rows, args.models)}\n\n${tokenCheck}`;
  writeFileSync(join(sealed, 'summary.md'), `# Scanner model comparison\n\n${photos.length} photos, effort ${args.effort}, ${new Date().toISOString()}\n\n${summary}\n\nTotal spent: ${money(spent, 2)}\n`);
  writeFileSync(join(sealed, 'review.html'), reviewPage(rows, photos, args.models, sealed, summary));
  if (!expected) {
    console.log(`\n${summary}\n\nTotal spent: ${money(spent, 2)}`);
    console.log(`\nResults: ${csvPath}\nOpen ${join(args.out, 'review.html')} in a browser to mark each answer right, partly or wrong.`);
    return;
  }
  const runId = randomBytes(8).toString('hex');
  const key = blindAnswers(photos.map((p) => p.file), args.models, (n) => randomInt(n));
  writeFileSync(join(sealed, 'key.json'), JSON.stringify({ run: runId, expectedSha256: expectedHash, answers: key }, null, 2));
  const scanRows: ScanRow[] = rows.map((r) => ({ file: r.photo.file, model: r.model, ok: r.outcome.kind === 'ok', seconds: r.ms / 1000, costMicros: r.outcome.costMicros }));
  writeFileSync(join(sealed, 'results.json'), JSON.stringify(scanRows, null, 2));
  writeFileSync(join(args.out, 'grading.html'), gradingPage(rows, photos, key, expected, runId, args.out));
  console.log(`\nTotal spent: ${money(spent, 2)}. ${tokenCheck}`);
  console.log(`\nBlind grading: open ${join(args.out, 'grading.html')}, mark every answer, press "Download my marks".`);
  console.log(`Don't open ${sealed} until then. Afterwards (free): npx tsx scripts/compare-models.ts --grade ${args.out} --marks <marks.json>`);
}

// Only run when executed directly.
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename ?? '')) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
