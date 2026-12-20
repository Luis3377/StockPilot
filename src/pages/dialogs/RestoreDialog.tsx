import { useLayoutEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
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

export function RestoreDialog({ open, onClose, onRestored }: { open: boolean; onClose: () => void; onRestored?: (restoredSettings: boolean) => void }) {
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
      await store.restore(backup, withSettings);
      // The data now matches that backup file, so it counts as this data's latest backup.
      if (dataset === 'real' && backup.exportedAt && !Number.isNaN(Date.parse(backup.exportedAt))) store.updateSettings({ lastBackupAt: backup.exportedAt });
      toast.success(`Restored ${plural(backup.data.items.length, 'item')} and ${plural(backup.data.sales.length, 'sale')}.`);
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
      open={open}
      onClose={onClose}
      title="Restore from backup"
      description={dataset === 'demo' ? 'This replaces the demo data.' : 'This replaces all the data saved here (in this browser or app). The backup file itself isn’t changed.'}
      testId="restore-dialog"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={() => void restore()} disabled={!backup || dataset === 'practice'} loading={busy}>
            Replace my data
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {dataset === 'practice' && (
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
            <p className="rounded-lg bg-warn-soft p-2 text-warn-text">
              Your current {plural(current.items.length, 'item')} and {plural(current.sales.length, 'sale')} will be replaced. Consider downloading a backup of them first.
            </p>
            <Checkbox checked={withSettings} onChange={setWithSettings} label="Also restore settings" description="Mode, theme, currency, alert thresholds and Learning Center progress." />
          </div>
        )}
      </div>
    </Dialog>
  );
}
