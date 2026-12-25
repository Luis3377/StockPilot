import { useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCheck, ClipboardCheck, Download, Minus, Plus, Search, X } from 'lucide-react';
import { compareCount, completeCount, discardCount, itemsInScope, keepCount, setCount, startCount, type CountDecision } from '../domain/actions';
import { knownCategories, knownLocations } from '../domain/calc';
import { formatDateTime, localDate } from '../domain/dates';
import type { CountLine, CountRecord, CountScope, Item } from '../domain/types';
import { store, useAppState } from '../data/store';
import { adjustmentsCsv, discrepancyCsv } from '../csv/exports';
import { downloadText, fileStamp } from '../lib/download';
import { useMoney } from '../lib/hooks';
import { useAction } from '../lib/useAction';
import { PageHeader, Card, SectionHeader } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { inputClass, Segmented, SelectField } from '../ui/Fields';
import { ItemThumb } from '../ui/Photo';
import { useConfirm } from '../ui/Confirm';
import { useToast } from '../ui/Toast';
import { cn } from '../ui/cn';
import { plural, pluralWord } from '../domain/format';
import { parseNumberInput, wholeNumberError } from '../domain/numbers';

const REASONS = ['Miscounted before', 'Damaged', 'Lost', 'Stolen', 'Sold but not recorded', 'Found extra', 'Received but not recorded', 'Other'];

function scopeLabel(scope: CountScope): string {
  if (scope.category) return `Category: ${scope.category}`;
  if (scope.location) return `Location: ${scope.location}`;
  return 'All items';
}

export function CountCheckPage() {
  const data = useAppState((s) => s.data);
  return data.countDraft ? <ActiveCount /> : <StartCount />;
}

function StartCount() {
  const data = useAppState((s) => s.data);
  const dataset = useAppState((s) => s.dataset);
  const run = useAction();
  const { money } = useMoney();
  const [by, setBy] = useState<'all' | 'category' | 'location'>('all');
  const [value, setValue] = useState('');
  const [viewing, setViewing] = useState<CountRecord | null>(null);
  const categories = knownCategories({ ...data, sales: [] });
  const locations = knownLocations(data);
  const scope: CountScope = { category: by === 'category' ? value || null : null, location: by === 'location' ? value || null : null };
  const inScope = itemsInScope(data.items, scope).length;
  const history = [...data.countHistory].reverse();
  const prefix = `stockpilot-${dataset === 'demo' ? 'demo-' : ''}`;
  const corrections = data.adjustments.filter((a) => a.source === 'count_check' || a.source === 'manual');

  return (
    <>
      <PageHeader title="Count Check" description="Compare what’s physically on your shelves with what StockPilot has recorded." />
      {data.items.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardCheck className="size-6" />} title="Nothing to count yet">
            Add items to your inventory first, then come back to check your physical stock against your records.
          </EmptyState>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_1fr] md:items-start">
            <div>
              <h2 className="text-lg font-semibold text-ink">Start a new count</h2>
              <ol className="mt-3 space-y-2 text-sm text-ink-2">
                <li>1. Choose what to count — everything, or one category or location.</li>
                <li>2. Enter how many of each item you physically find.</li>
                <li>3. Review missing and extra items, then approve the adjustments you agree with.</li>
              </ol>
              <p className="mt-3 text-xs text-muted">Your progress is saved as you go, so you can count over several sessions.</p>
            </div>
            <div className="space-y-4 rounded-2xl bg-surface-2 p-4">
              <Segmented
                label="What to count"
                className="w-full"
                value={by}
                onChange={(v) => {
                  setBy(v);
                  setValue('');
                }}
                options={[
                  { value: 'all', label: 'Everything' },
                  { value: 'category', label: 'A category' },
                  { value: 'location', label: 'A location' },
                ]}
              />
              {by !== 'all' && (
                <SelectField label={by === 'category' ? 'Category' : 'Location'} value={value} onChange={setValue}>
                  <option value="">Choose…</option>
                  {(by === 'category' ? categories : locations).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </SelectField>
              )}
              <Button
                variant="primary"
                className="w-full"
                disabled={(by !== 'all' && !value) || inScope === 0}
                onClick={() => run(() => store.update((d) => startCount(d, scope)), `Count started for ${plural(inScope, 'item')}.`)}
              >
                Start counting {inScope > 0 && plural(inScope, 'item')}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <SectionHeader title="Past counts" as="h2" />
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-ink-2">No counts completed yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {history.map((c) => {
                const diffs = c.lines.filter((l) => l.status !== 'match');
                const applied = c.lines.filter((l) => l.applied);
                const net = applied.reduce((s, l) => s + l.valueDifference, 0);
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{formatDateTime(c.completedAt)}</p>
                      <p className="text-xs text-ink-2">
                        {scopeLabel(c.scope)} · {c.lines.length} counted · {plural(diffs.length, 'difference')} · {applied.length} applied ({money(net)})
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setViewing(c)}>
                        View
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => downloadText(`${prefix}count-${localDate(c.completedAt)}.csv`, discrepancyCsv(c.lines, localDate(c.completedAt)))}>
                        CSV
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card className="p-4 sm:p-5">
          <SectionHeader
            title="Adjustment log"
            description="Every approved correction and its reason"
            as="h2"
            action={
              corrections.length > 0 && (
                <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => downloadText(`${prefix}adjustments-${fileStamp()}.csv`, adjustmentsCsv(data.adjustments))}>
                  Export
                </Button>
              )
            }
          />
          {corrections.length === 0 ? (
            <p className="mt-3 text-sm text-ink-2">No adjustments yet.</p>
          ) : (
            <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
              {[...corrections].reverse().map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm break-words text-ink" title={a.itemName}>
                      {a.itemName}
                    </p>
                    <p className="truncate text-xs text-ink-2">
                      {formatDateTime(a.date)} · {a.source === 'count_check' ? 'Count Check' : 'Manual'} · {a.reason || 'No reason'}
                    </p>
                  </div>
                  <span className={cn('tabular shrink-0 text-sm font-medium', a.difference < 0 ? 'text-bad-text' : 'text-good-text')}>
                    {a.difference > 0 ? '+' : ''}
                    {a.difference} · {money(a.valueDifference)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Dialog open={viewing !== null} onClose={() => setViewing(null)} title="Count results" description={viewing ? `${formatDateTime(viewing.completedAt)} · ${scopeLabel(viewing.scope)}` : ''} size="lg">
        {viewing && <LinesTable lines={viewing.lines} money={money} showApplied />}
      </Dialog>
    </>
  );
}

function LinesTable({ lines, money, showApplied }: { lines: CountLine[]; money: (n: number) => string; showApplied?: boolean }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Count lines">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-xs text-ink-2">
          <tr>
            <th className="py-2 font-medium">Item</th>
            <th className="py-2 text-right font-medium">Recorded</th>
            <th className="py-2 text-right font-medium">Counted</th>
            <th className="py-2 text-right font-medium">Difference</th>
            <th className="py-2 text-right font-medium">Value</th>
            {showApplied && <th className="py-2 pl-3 font-medium">Outcome</th>}
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-line">
          {lines.map((l) => (
            <tr key={l.itemId}>
              <td className="py-2 pr-2 text-ink">{l.itemName}</td>
              <td className="py-2 text-right text-ink-2">{l.recordedQuantity}</td>
              <td className="py-2 text-right text-ink">{l.countedQuantity}</td>
              <td className={cn('py-2 text-right font-medium', l.difference < 0 ? 'text-bad-text' : l.difference > 0 ? 'text-good-text' : 'text-ink-2')}>
                {l.difference > 0 ? '+' : ''}
                {l.difference}
              </td>
              <td className="py-2 text-right text-ink">{money(l.valueDifference)}</td>
              {showApplied && <td className="py-2 pl-3 text-xs text-ink-2">{l.status === 'match' ? 'Match' : l.applied ? `Adjusted · ${l.reason}` : 'Not applied'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Filter = 'all' | 'todo' | 'diff';

function ActiveCount() {
  const data = useAppState((s) => s.data);
  const dataset = useAppState((s) => s.dataset);
  const draft = data.countDraft!;
  const confirm = useConfirm();
  const toast = useToast();
  const { money } = useMoney();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const scoped = useMemo(() => itemsInScope(data.items, draft.scope).sort((a, b) => (a.location || '').localeCompare(b.location || '') || a.name.localeCompare(b.name)), [data.items, draft.scope]);
  const cmp = compareCount(data.items, draft);
  const counted = cmp.lines.length;
  const lineById = new Map(cmp.lines.map((l) => [l.itemId, l]));
  const changed = cmp.changedSinceCounted;
  const changedCount = Object.keys(changed).length;
  const needsAttention = (id: string) => (lineById.get(id)?.difference ?? 0) !== 0 || id in changed;
  const visible = scoped.filter((i) => {
    if (q.trim() && !`${i.name} ${i.sku} ${i.location}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (filter === 'todo') return draft.counts[i.id] === undefined;
    if (filter === 'diff') return needsAttention(i.id);
    return true;
  });

  const update = (itemId: string, value: number | null) => {
    try {
      store.update((d) => setCount(d, itemId, value));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save that count.');
    }
  };

  const discard = async () => {
    const ok = await confirm({
      title: 'Discard this count?',
      message:
        counted === 0
          ? 'Nothing has been counted yet. Inventory quantities are not changed.'
          : `The ${plural(counted, 'count')} you’ve entered will be thrown away. Inventory quantities are not changed.`,
      confirmLabel: 'Discard count',
    });
    if (ok) {
      store.update(discardCount);
      toast.info('Count discarded. No quantities were changed.');
    }
  };

  return (
    <>
      <PageHeader
        title="Count Check"
        description={`${scopeLabel(draft.scope)} · started ${formatDateTime(draft.startedAt)}`}
        eyebrow={<Badge tone="accent">Count in progress</Badge>}
        actions={
          <>
            <Button variant="ghost" icon={<X className="size-4" />} onClick={() => void discard()}>
              Discard
            </Button>
            <Button icon={<Download className="size-4" />} disabled={counted === 0} onClick={() => downloadText(`stockpilot-${dataset === 'demo' ? 'demo-' : ''}count-draft-${fileStamp()}.csv`, discrepancyCsv(cmp.lines, fileStamp()))}>
              Discrepancy report
            </Button>
            <Button variant="primary" icon={<CheckCheck className="size-4" />} disabled={counted === 0} onClick={() => setReviewing(true)}>
              Review & finish
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="count-summary">
        <SummaryTile label="Counted" value={`${counted} / ${cmp.totalInScope}`} />
        <SummaryTile label="Matching" value={String(cmp.matching)} tone="good" />
        <SummaryTile label="Missing" value={plural(cmp.missingUnits, 'unit')} sub={money(cmp.missingValue)} tone={cmp.missingUnits ? 'bad' : undefined} testId="count-missing" />
        <SummaryTile label="Extra" value={plural(cmp.excessUnits, 'unit')} sub={money(cmp.excessValue)} tone={cmp.excessUnits ? 'warn' : undefined} testId="count-excess" />
        <SummaryTile label="Net value difference" value={money(cmp.netValueDifference)} tone={cmp.netValueDifference < 0 ? 'bad' : undefined} testId="count-net" />
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${cmp.totalInScope ? (counted / cmp.totalInScope) * 100 : 0}%` }} />
      </div>

      {/* Centred: when the switch is taller than the search box, the box (and its icon) stays its own height (SP-035). */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item…" aria-label="Find an item to count" className={cn(inputClass, 'border-line-strong pl-9')} />
        </div>
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'todo', label: `Not counted (${cmp.uncounted.length})` },
            { value: 'diff', label: `Differences (${scoped.filter((i) => needsAttention(i.id)).length})` },
          ]}
        />
      </div>

      {changedCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn-text" role="status" data-testid="count-changed-banner">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            Stock changed for {plural(changedCount, 'item')} since you counted {pluralWord(changedCount, 'it', 'them')}, so {pluralWord(changedCount, 'its', 'their')} difference may be wrong. Recount, or keep your count if it’s still right.
          </span>
          {filter !== 'diff' && (
            <button type="button" onClick={() => setFilter('diff')} className="font-semibold underline">
              Show {pluralWord(changedCount, 'it', 'them')}
            </button>
          )}
        </div>
      )}

      <Card className="mt-3 overflow-hidden">
        {visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-2">{filter === 'todo' ? 'Everything here has been counted. 🎉' : 'Nothing matches.'}</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="count-list">
            {visible.map((item) => (
              <CountRow
                key={item.id}
                item={item}
                counted={draft.counts[item.id]}
                changedFrom={changed[item.id]}
                line={lineById.get(item.id)}
                onChange={(v) => update(item.id, v)}
                onKeep={() => store.update((d) => keepCount(d, item.id))}
                money={money}
              />
            ))}
          </ul>
        )}
      </Card>
      {cmp.uncounted.length > 0 && counted > 0 && <p className="mt-2 text-xs text-muted">Items you don’t count are left unchanged when you finish.</p>}

      <ReviewDialog open={reviewing} onClose={() => setReviewing(false)} lines={cmp.lines} changed={changed} uncounted={cmp.uncounted.length} />
    </>
  );
}

function SummaryTile({ label, value, sub, tone, testId }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' | 'warn'; testId?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-card" data-testid={testId}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className={cn('mt-1 text-lg font-semibold', tone === 'bad' ? 'text-bad-text' : tone === 'warn' ? 'text-warn-text' : tone === 'good' ? 'text-good-text' : 'text-ink')}>{value}</div>
      {sub && <div className="text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

interface CountRowProps {
  item: Item;
  counted: number | undefined;
  /** Recorded quantity when the item was counted, if stock has changed since. */
  changedFrom: number | undefined;
  line?: CountLine;
  onChange: (v: number | null) => void;
  onKeep: () => void;
  money: (n: number) => string;
}

function CountRow({ item, counted, changedFrom, line, onChange, onKeep, money }: CountRowProps) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const shown = text ?? (counted === undefined ? '' : String(counted));
  // A count is kept exactly as typed until it's a whole number: characters used to be stripped as
  // you typed, so "1.5" counted 15 and "1e3" counted 13, without a word.
  const set = (n: number | null) => {
    setText(null);
    setProblem(null);
    onChange(n);
  };
  const commit = (raw: string) => {
    if (raw.trim() === '') return set(null);
    const n = parseNumberInput(raw);
    if (Number.isInteger(n) && n >= 0) set(n);
    else setProblem(wholeNumberError(raw) ?? 'Use a whole number, like 3.');
  };
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5" data-testid="count-row">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <ItemThumb photoId={item.photoIds[0]} name={item.name} className="size-11 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-medium break-words text-ink" title={item.name}>
            {item.name}
          </p>
          <p className="truncate text-xs text-ink-2">
            {[item.sku, item.location].filter(Boolean).join(' · ')} · Recorded: <strong className="text-ink">{item.quantity}</strong>
          </p>
          {changedFrom !== undefined && (
            <div className="mt-1.5 text-xs text-warn-text" data-testid="count-changed">
              <p className="flex items-start gap-1.5 font-medium">
                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>
                  Stock changed since you counted this <span className="whitespace-nowrap">({changedFrom} → {item.quantity})</span>. Recount?
                </span>
              </p>
              <div className="mt-1 flex gap-3 pl-5">
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => {
                    set(null);
                    inputRef.current?.focus();
                  }}
                >
                  Recount
                </button>
                <button type="button" className="font-semibold underline" onClick={onKeep}>
                  Keep count
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          {line ? (
            <span className={cn('w-28 text-right text-xs font-medium', line.status === 'missing' ? 'text-bad-text' : line.status === 'excess' ? 'text-warn-text' : 'text-good-text')}>
              {line.status === 'match' ? '✓ Matches' : `${line.difference > 0 ? '+' : ''}${line.difference} (${money(line.valueDifference)})`}
            </span>
          ) : (
            <button type="button" onClick={() => set(item.quantity)} className="w-28 rounded-lg px-2 py-1 text-right text-xs font-medium text-accent-text hover:bg-accent-soft">
              Matches ({item.quantity})
            </button>
          )}
          <div className="flex items-stretch">
            <button type="button" aria-label={`One fewer ${item.name}`} onClick={() => set(Math.max(0, (counted ?? item.quantity) - 1))} className="flex w-10 items-center justify-center rounded-l-xl border border-r-0 border-line-strong bg-surface-2 text-ink-2">
              <Minus className="size-4" />
            </button>
            <input
              ref={inputRef}
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label={`Counted quantity for ${item.name}`}
              placeholder="—"
              value={shown}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? problemId : undefined}
              onChange={(e) => {
                setText(e.target.value);
                setProblem(null);
              }}
              onBlur={(e) => commit(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className={cn(inputClass, 'tabular w-16 rounded-none! border-line-strong px-1 text-center')}
            />
            <button type="button" aria-label={`One more ${item.name}`} onClick={() => set((counted ?? item.quantity) + 1)} className="flex w-10 items-center justify-center rounded-r-xl border border-l-0 border-line-strong bg-surface-2 text-ink-2">
              <Plus className="size-4" />
            </button>
          </div>
        </div>
        {problem && (
          <p id={problemId} role="alert" className="text-xs font-medium text-bad-text sm:text-right">
            {problem}
          </p>
        )}
      </div>
    </li>
  );
}

function ReviewDialog({ open, onClose, lines, changed, uncounted }: { open: boolean; onClose: () => void; lines: CountLine[]; changed: Record<string, number>; uncounted: number }) {
  const { money } = useMoney();
  const toast = useToast();
  const diffs = lines.filter((l) => l.status !== 'match');
  const [decisions, setDecisions] = useState<Record<string, { apply: boolean; reason: string; note: string }>>({});
  // Rows whose stock changed after counting start unticked so a stale count can't adjust stock by default.
  // No reason is preselected: the user chooses one for each adjustment they apply.
  const get = (l: CountLine) => decisions[l.itemId] ?? { apply: !(l.itemId in changed), reason: '', note: '' };
  const [showMissing, setShowMissing] = useState(false);
  const changedCount = lines.filter((l) => l.itemId in changed).length;
  const setD = (l: CountLine, patch: Partial<{ apply: boolean; reason: string; note: string }>) => setDecisions((d) => ({ ...d, [l.itemId]: { ...get(l), ...patch } }));
  const applyCount = diffs.filter((l) => get(l).apply).length;
  const net = diffs.filter((l) => get(l).apply).reduce((s, l) => s + l.valueDifference, 0);

  // Shown above the buttons while any applied adjustment has no reason; it goes as soon as each
  // has one (a toast stayed on screen after they were chosen, and covered the buttons).
  const missingReason = diffs.filter((l) => get(l).apply && !get(l).reason);
  const finish = () => {
    if (missingReason.length) {
      setShowMissing(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="count-review"] [aria-invalid="true"]')?.focus());
      return;
    }
    const list: CountDecision[] = diffs.map((l) => {
      const d = get(l);
      const reason = d.reason === 'Other' ? d.note.trim() || 'Other' : d.note.trim() ? `${d.reason} — ${d.note.trim()}` : d.reason;
      return { itemId: l.itemId, apply: d.apply, reason };
    });
    try {
      const r = store.commit((data) => completeCount(data, list));
      toast.success(r.appliedCount ? `Count finished. ${plural(r.appliedCount, 'adjustment')} applied.` : 'Count finished. No quantities changed.');
      setDecisions({});
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not finish the count.');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Review differences"
      description={`${lines.length} counted · ${plural(diffs.length, 'difference')}${uncounted ? ` · ${uncounted} not counted (left unchanged)` : ''}`}
      size="lg"
      testId="count-review"
      footerTop={
        showMissing && missingReason.length > 0 ? (
          <p role="alert" className="mb-2 text-sm font-medium text-bad-text" data-testid="review-missing-reasons">
            Choose a reason for {plural(missingReason.length, 'adjustment')} before applying.
          </p>
        ) : null
      }
      footer={
        <>
          <Button onClick={onClose}>Keep counting</Button>
          <Button variant="primary" onClick={finish}>
            {applyCount ? `Apply ${plural(applyCount, 'adjustment')} & finish` : 'Finish without changes'}
          </Button>
        </>
      }
    >
      {diffs.length === 0 ? (
        <EmptyState icon={<CheckCheck className="size-6" />} title="Everything you counted matches">
          No adjustments are needed. Finishing saves this count to your history.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-2">
            Approved adjustments set each item’s quantity to what you counted. Net effect on inventory value: <strong className={net < 0 ? 'text-bad-text' : 'text-ink'}>{money(net)}</strong>
          </p>
          {changedCount > 0 && (
            <p className="flex gap-1.5 rounded-xl bg-warn-soft p-3 text-sm text-warn-text">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              Stock changed for {plural(changedCount, 'item')} after you counted {pluralWord(changedCount, 'it', 'them')}. {pluralWord(changedCount, 'It is', 'They are')} left unticked; recount first, or tick to apply anyway.
            </p>
          )}
          <ul className="space-y-2">
            {diffs.map((l) => {
              const d = get(l);
              return (
                <li key={l.itemId} className={cn('rounded-2xl border p-3', d.apply ? 'border-line-strong' : 'border-line opacity-70')} data-testid="review-line">
                  <div className="flex items-start gap-3">
                    <input type="checkbox" checked={d.apply} onChange={(e) => setD(l, { apply: e.target.checked })} aria-label={`Apply adjustment for ${l.itemName}`} className="mt-1 size-5 shrink-0 accent-[var(--accent)]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-ink">{l.itemName}</p>
                        <Badge tone={l.status === 'missing' ? 'bad' : 'warn'}>
                          {l.status === 'missing' ? `${-l.difference} missing` : `${l.difference} extra`} · {money(l.valueDifference)}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-2">
                        Recorded {l.recordedQuantity} → counted {l.countedQuantity}
                      </p>
                      {l.itemId in changed && (
                        <p className="mt-0.5 text-xs font-medium text-warn-text">
                          Stock changed since you counted this <span className="whitespace-nowrap">({changed[l.itemId]} → {l.recordedQuantity})</span>. Recount?
                        </p>
                      )}
                      {d.apply && (
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <select
                              value={d.reason}
                              onChange={(e) => setD(l, { reason: e.target.value })}
                              aria-label={`Reason for ${l.itemName}`}
                              aria-invalid={showMissing && !d.reason}
                              className={cn(inputClass, 'h-10 sm:text-sm', showMissing && !d.reason ? 'border-bad' : 'border-line-strong')}
                              data-testid="review-reason"
                            >
                              <option value="" disabled>
                                Choose a reason…
                              </option>
                              {REASONS.map((r) => (
                                <option key={r}>{r}</option>
                              ))}
                            </select>
                            {showMissing && !d.reason && (
                              <p className="mt-1 text-xs text-bad-text" role="alert">
                                Choose why the quantity is {l.status === 'missing' ? 'lower' : 'higher'}.
                              </p>
                            )}
                          </div>
                          <input value={d.note} onChange={(e) => setD(l, { note: e.target.value })} placeholder="Note (optional)" aria-label={`Note for ${l.itemName}`} className={cn(inputClass, 'h-10 border-line-strong sm:text-sm')} />
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}


