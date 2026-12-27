import { isDomainError } from '../../domain/errors';
import { useLayoutEffect, useRef, useState } from 'react';
import { CheckCircle2, FileUp, AlertTriangle, Download } from 'lucide-react';
import { applyInventoryImport, importTemplateCsv, previewInventoryImport, type DuplicateHandling, type ImportPreview, type ImportRow } from '../../csv/inventoryImport';
import { PRACTICE_DATA_LOCK, PracticeLockError, store, useAppState } from '../../data/store';
import { downloadText, readFileText } from '../../lib/download';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Fields';
import { useToast } from '../../ui/Toast';
import { plural, pluralWord } from '../../domain/format';
import { useMoney } from '../../lib/hooks';

type Bulk = {
  preview: ImportPreview;
  apply: (data: import('../../domain/types').AppData) => ReturnType<typeof applyInventoryImport>;
  saved: () => void;
};
export function ImportDialog({ open, onClose, initial: selected, bulk: proposed }: { bulk?: Bulk; initial?: { name: string; text: string }; open: boolean; onClose: () => void }) {
  const initial = import.meta.env.MODE === 'askai' ? selected : undefined;
  const bulk = import.meta.env.MODE === 'askai' ? proposed : undefined;
  const data = useAppState((s) => s.data);
  const practicing = useAppState((s) => s.dataset === 'practice');
  const collector = useAppState((s) => s.settings.mode === 'collector');
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [handling, setHandling] = useState<DuplicateHandling>('skip');
  const [error, setError] = useState<string | null>(null);

  // Reset before the form is painted (a layout effect): it never shows the last form's values, and
  // nothing typed straight after opening is overwritten.
  useLayoutEffect(() => {
    if (open) {
      setFileName(initial?.name ?? '');
      setText(initial?.text ?? null);
      setHandling('skip');
      setError(null);
    }
  }, [open, initial]);

  const preview: ImportPreview | null = bulk?.preview ?? (text === null ? null : previewInventoryImport(text, data));
  const duplicates = preview?.rows.filter((r) => r.duplicateOf).length ?? 0;
  const fresh = (preview?.rows.length ?? 0) - duplicates;
  const willImport = fresh + (handling === 'update' ? duplicates : 0);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > 10 * 1024 * 1024) {
      setError('That file is over 10 MB. Split it into smaller files.');
      return;
    }
    try {
      setText(await readFileText(file));
      setFileName(file.name);
    } catch {
      setError('The file could not be read.');
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const run = () => {
    if (!preview) return;
    let result: ReturnType<typeof applyInventoryImport>;
    try {
      result = store.importInventory((d) => bulk ? bulk.apply(d) : applyInventoryImport(d, preview, handling));
    } catch (e) {
      // e.g. purchase dates in a closed month
      toast.error(isDomainError(e) || e instanceof PracticeLockError ? e.message : 'The import could not be applied. Your data was not changed.');
      return;
    }
    const parts = [`${result.added} added`];
    if (result.updated) parts.push(`${result.updated} updated`);
    if (result.skipped) parts.push(`${result.skipped} duplicates skipped`);
    if (result.failed.length) parts.push(`${result.failed.length} failed`);
    toast.success(`Import finished: ${parts.join(', ')}.`);
    if (bulk) bulk.saved();
    else onClose();
  };

  return (
    <Dialog
      // Choosing a file isn’t typed work.
      confirmDiscard={false}
      open={open}
      onClose={onClose}
      title={bulk ? "Confirm new inventory" : "Import inventory from CSV"}
      description={bulk ? "Check every new item before saving. Existing stock stays separate." : "Spreadsheet exports from Excel, Google Sheets or other apps work."}
      size="lg"
      testId="import-dialog"
      footer={
        <>
          <Button onClick={onClose}>{bulk ? "Back to drafts" : "Cancel"}</Button>
          <Button variant="primary" onClick={run} disabled={practicing || !preview || willImport === 0}>
            {willImport > 0 ? `${bulk ? 'Save' : 'Import'} ${plural(willImport, 'item')}` : 'Import'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {practicing && (
          <p role="note" className="rounded-xl bg-demo-soft p-3 text-sm text-ink" data-testid="practice-data-lock">
            {PRACTICE_DATA_LOCK}
          </p>
        )}
        {!bulk && <div className="rounded-2xl border border-dashed border-line-strong bg-surface-2 p-5 text-center">
          <FileUp className="mx-auto mb-2 size-6 text-ink-2" />
          <p className="text-sm text-ink-2">
            {fileName ? (
              <>
                Selected <strong className="text-ink">{fileName}</strong>
              </>
            ) : (
              'Choose a .csv file. Required columns: name, quantity, unit_cost.'
            )}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => inputRef.current?.click()}>
              {fileName ? 'Choose another file' : 'Choose CSV file'}
            </Button>
            <Button icon={<Download className="size-4" />} onClick={() => downloadText('stockpilot-import-template.csv', importTemplateCsv())}>
              Download template
            </Button>
          </div>
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file to import" data-testid="import-file" onChange={(e) => void choose(e.target.files?.[0])} />
        </div>}
        {error && <p className="text-sm text-bad-text">{error}</p>}

        {preview && preview.missingColumns.length > 0 && (
          <div className="rounded-xl bg-bad-soft p-3 text-sm text-bad-text" role="alert">
            <strong>Missing required {preview.missingColumns.length === 1 ? 'column' : 'columns'}:</strong> {preview.missingColumns.join(', ')}.
            {preview.matchedColumns.length > 0 && <> Found: {preview.matchedColumns.join(', ')}.</>} Download the template to see the expected headers.
          </div>
        )}

        {preview && preview.missingColumns.length === 0 && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center" data-testid="import-summary">
              <Summary label="New items" value={fresh} />
              <Summary label="Already in inventory" value={duplicates} />
              <Summary label="Rows with errors" value={preview.errors.length} bad={preview.errors.length > 0} />
            </div>
            {duplicates > 0 && (
              <div className="rounded-xl border border-line p-3">
                <p className="mb-2 text-sm text-ink">
                  {plural(duplicates, 'row')} {pluralWord(duplicates, 'matches an item', 'match items')} you already have (same SKU, or same name and category). What should happen?
                </p>
                <Segmented
                  label="Duplicates"
                  value={handling}
                  onChange={setHandling}
                  options={[
                    { value: 'skip', label: 'Skip them' },
                    { value: 'update', label: 'Update existing items' },
                  ]}
                />
              </div>
            )}
            {preview.rows.length > 0 && <PreviewRows rows={preview.rows} collector={collector} all={!!bulk} />}
            {preview.ignoredColumns.length > 0 && <p className="text-xs text-muted">Ignored columns: {preview.ignoredColumns.join(', ')}</p>}
            {preview.errors.length > 0 && (
              <IssueList title={`${plural(preview.errors.length, 'row')} will be skipped`} issues={preview.errors} tone="bad" />
            )}
            {preview.warnings.length > 0 && <IssueList title="Worth checking" issues={preview.warnings} tone="warn" />}
            {preview.errors.length === 0 && preview.rows.length > 0 && (
              <p className="flex items-center gap-2 text-sm text-good-text">
                <CheckCircle2 className="size-4" /> {preview.rows.length === 1 ? 'The row looks good.' : `All ${plural(preview.rows.length, 'row')} look good.`}
              </p>
            )}
            {preview.fileRows === 0 && <p className="text-sm text-ink-2">The file has a header but no rows.</p>}
          </>
        )}
      </div>
    </Dialog>
  );
}

const PREVIEW_LIMIT = 50;

/**
 * The rows that will be imported, with the amounts as they'll be saved, so a misread amount can be
 * caught before anything changes (SP-018).
 */
function PreviewRows({ rows, collector, all }: { rows: ImportRow[]; collector: boolean; all: boolean }) {
  const { money } = useMoney();
  const shown = all ? rows : rows.slice(0, PREVIEW_LIMIT);
  return (
    <div className="rounded-xl border border-line">
      <h3 className="border-b border-line px-3 py-2 text-sm font-medium text-ink">What will be imported</h3>
      <ul className="max-h-64 divide-y divide-line overflow-y-auto" aria-label="Rows to import">
        {shown.map((r) => (
          <li key={r.rowNumber} className="px-3 py-2 text-sm" data-testid="import-preview-row">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 break-words font-medium text-ink">{r.input.name}</span>
              <span className="shrink-0 text-xs text-muted">Row {r.rowNumber}</span>
            </div>
            <div className="tabular text-ink-2">
              Qty {r.input.quantity ?? 0} · {collector ? 'Paid' : 'Cost'} {money(r.input.unitCost ?? 0)} each
              {r.input.askingPrice != null && <> · Asking {money(r.input.askingPrice)}</>}
              {r.input.estimatedValue != null && <> · Est. value {money(r.input.estimatedValue)}</>}
              {r.duplicateOf && <> · matches an existing item</>}
            </div>
          </li>
        ))}
      </ul>
      {rows.length > shown.length && <p className="border-t border-line px-3 py-2 text-xs text-muted">…and {plural(rows.length - shown.length, 'more row')}.</p>}
    </div>
  );
}

function Summary({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className={`text-xl font-semibold ${bad ? 'text-bad-text' : 'text-ink'}`}>{value}</div>
      <div className="text-xs text-ink-2">{label}</div>
    </div>
  );
}

function IssueList({ title, issues, tone }: { title: string; issues: { rowNumber: number; messages: string[] }[]; tone: 'bad' | 'warn' }) {
  return (
    <div className={`rounded-xl p-3 ${tone === 'bad' ? 'bg-bad-soft' : 'bg-warn-soft'}`}>
      <p className={`mb-2 flex items-center gap-1.5 text-sm font-medium ${tone === 'bad' ? 'text-bad-text' : 'text-warn-text'}`}>
        <AlertTriangle className="size-4" /> {title}
      </p>
      <ul className="max-h-40 space-y-1 overflow-y-auto text-sm text-ink">
        {issues.map((i) => (
          <li key={i.rowNumber}>
            <span className="font-medium">Row {i.rowNumber}:</span> {i.messages.join(' ')}
          </li>
        ))}
      </ul>
    </div>
  );
}
