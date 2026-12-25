import { useLayoutEffect, useRef, useState } from 'react';
import { CheckCircle2, FileUp } from 'lucide-react';
import { parseBackup, type ParsedBackup } from '../../data/backup';
import { PRACTICE_DATA_LOCK, store, useAppState } from '../../data/store';
import { isDomainError } from '../../domain/errors';
import { formatDateTime } from '../../domain/dates';
import { readFileText } from '../../lib/download';
import { forgetPhotos } from '../../ui/Photo';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Fields';
import { useToast } from '../../ui/Toast';
import { plural } from '../../domain/format';
import { recordProblem } from '../../lib/diagnostics';

/**
 * Restore from a backup file, or (checkOnly) just read one and say what's in it and whether it can
 * be restored completely. Checking changes nothing.
 */
export function RestoreDialog({ open, onClose, onRestored, checkOnly = false }: { open: boolean; onClose: () => void; onRestored?: (restoredSettings: boolean) => void; checkOnly?: boolean }) {
  const current = useAppState((s) => s.data);
  const dataset = useAppState((s) => s.dataset);
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<ParsedBackup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [withSettings, setWithSettings] = useState(true);
  const [busy, setBusy] = useState(false);

  // Reset before the form is painted (a layout effect): it never shows the last form's values, and
  // nothing typed straight after opening is overwritten.
  useLayoutEffect(() => {
    if (open) {
      setBackup(null);
      setError(null);
      setWithSettings(true);
    }
  }, [open]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBackup(null);
    try {
      setBackup(parseBackup(await readFileText(file)));
    } catch (e) {
      setError(isDomainError(e) ? e.message : 'The file could not be read.');
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const restore = async () => {
    if (!backup) return;
    setBusy(true);
    try {
      forgetPhotos(current.items.flatMap((i) => i.photoIds));
      const result = await store.restore(backup, withSettings);
      // The data now matches that backup file, so it counts as this data's latest backup.
      if (dataset === 'real' && backup.exportedAt && !Number.isNaN(Date.parse(backup.exportedAt))) store.updateSettings({ lastBackupAt: backup.exportedAt });
      if (result.verified) {
        toast.success(`Restored and checked: ${plural(backup.data.items.length, 'item')} and ${plural(backup.data.sales.length, 'sale')}.`);
      } else {
        recordProblem('restore check', new Error(result.problems.join('; ')));
        toast.error(`Restored, but checking what was saved found a difference (${result.problems[0]}). Keep the backup file, and please report this (Settings → Copy diagnostics).`);
      }
      onClose();
      onRestored?.(withSettings);
    } catch {
      toast.error('Restore failed. Your existing data was not changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      // Choosing a file isn’t typed work.
      confirmDiscard={false}
      open={open}
      onClose={onClose}
      title={checkOnly ? 'Check a backup file' : 'Restore from backup'}
      description={
        checkOnly
          ? 'See what a backup file contains and whether it can be restored completely. Nothing here is changed.'
          : dataset === 'demo'
            ? 'This replaces the demo data.'
            : 'This replaces all the data saved here (in this browser or app). The backup file itself isn’t changed.'
      }
      testId={checkOnly ? 'check-backup-dialog' : 'restore-dialog'}
      footer={
        checkOnly ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="danger" onClick={() => void restore()} disabled={!backup || dataset === 'practice'} loading={busy}>
              Replace my data
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {dataset === 'practice' && !checkOnly && (
          <p role="note" className="rounded-xl bg-demo-soft p-3 text-sm text-ink" data-testid="practice-data-lock">
            {PRACTICE_DATA_LOCK}
          </p>
        )}
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface-2 p-5 text-center">
          <FileUp className="mx-auto mb-2 size-6 text-ink-2" />
          <p className="text-sm text-ink-2">Choose a StockPilot backup file (.json).</p>
          <Button className="mt-3" variant="primary" onClick={() => inputRef.current?.click()}>
            Choose backup file
          </Button>
          <input ref={inputRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Backup file" data-testid="restore-file" onChange={(e) => void choose(e.target.files?.[0])} />
        </div>
        {error && (
          <p className="rounded-xl bg-bad-soft p-3 text-sm text-bad-text" role="alert">
            {error}
          </p>
        )}
        {backup && (
          <div className="space-y-3 rounded-xl border border-line p-4 text-sm">
            <p className="text-ink">
              Backup from <strong>{backup.exportedAt ? formatDateTime(backup.exportedAt) : 'an unknown date'}</strong>
              {backup.dataset === 'demo' && ' (demo data)'}
            </p>
            <ul className="grid grid-cols-2 gap-2 text-ink-2">
              <li>{plural(backup.data.items.length, 'item')}</li>
              <li>{plural(backup.data.sales.length, 'sale')}</li>
              <li>{plural(backup.photos.length, 'photo')}</li>
              <li>{plural(backup.data.countHistory.length, 'count')}</li>
              {backup.data.lots.length > 0 && <li>{plural(backup.data.lots.length, 'bulk lot')}</li>}
            </ul>
            {backup.problems.length > 0 ? (
              <div className="rounded-lg bg-warn-soft p-2 text-warn-text" role="alert" data-testid="backup-problems">
                <p className="font-medium">Not everything in this file can be restored:</p>
                <ul className="mt-1 list-disc pl-5">
                  {backup.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <p className="mt-1">Everything else restores normally. If you have a newer backup, try that one.</p>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-good-text" data-testid="backup-complete">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden /> Every record and photo in this file can be restored.
              </p>
            )}
            {checkOnly ? (
              <p className="text-ink-2">
                The records here now: {plural(current.items.length, 'item')} and {plural(current.sales.length, 'sale')}.
              </p>
            ) : (
              <>
                <p className="rounded-lg bg-warn-soft p-2 text-warn-text">
                  Your current {plural(current.items.length, 'item')} and {plural(current.sales.length, 'sale')} will be replaced. Consider downloading a backup of them first.
                </p>
                <Checkbox checked={withSettings} onChange={setWithSettings} label="Also restore settings" description="Mode, theme, currency, alert thresholds and Learning Center progress." />
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
