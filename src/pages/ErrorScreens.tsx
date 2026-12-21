import { useState } from 'react';
import { Download, Loader2, TriangleAlert } from 'lucide-react';
import { store } from '../data/store';
import { downloadText, fileStamp } from '../lib/download';
import { CopyDiagnostics } from './CopyDiagnostics';
import { Button, LinkButton, buttonClass } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { ErrorDetails } from '../ui/ErrorBoundary';

const SAVED = 'Records you’ve already saved are still stored in this browser.';

/** While a screen's file is being fetched (the first visit to it). */
export function ScreenLoading() {
  return (
    <div className="flex justify-center py-16 text-ink-2" role="status" aria-live="polite" data-testid="screen-loading">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** A screen's file couldn't be fetched: usually StockPilot was updated since this tab opened, or the connection dropped. */
export function isLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk|error loading dynamically/i.test(error.message);
}

/** Shown in place of one screen that failed to render. The menus around it keep working. */
export function ScreenError({ error, reset }: { error: Error; reset: () => void }) {
  if (isLoadError(error)) {
    return (
      <div className="mx-auto max-w-lg py-10 text-center" data-testid="screen-error">
        <div role="alert">
          <TriangleAlert className="mx-auto size-8 text-warn-text" aria-hidden />
          <h1 className="mt-3 text-xl font-semibold">This screen couldn’t be loaded</h1>
          <p className="mt-2 text-sm text-ink-2">
            StockPilot may have been updated since you opened it, or the connection dropped. Reload to get the latest version. {SAVED}
          </p>
        </div>
        <Button variant="primary" className="mt-6" onClick={() => window.location.reload()}>
          Reload StockPilot
        </Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-lg py-10 text-center" data-testid="screen-error">
      <div role="alert">
        <TriangleAlert className="mx-auto size-8 text-warn-text" aria-hidden />
        <h1 className="mt-3 text-xl font-semibold">This screen ran into a problem</h1>
        <p className="mt-2 text-sm text-ink-2">Something on it couldn’t be shown. {SAVED} The rest of StockPilot still works.</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
        <LinkButton to="/" onClick={reset}>
          Go to Overview
        </LinkButton>
        <Button onClick={() => window.location.reload()}>Reload StockPilot</Button>
      </div>
      <p className="mt-4 text-sm text-ink-2">If it keeps happening, please note what you were doing and include the details below when you report it.</p>
      <ErrorDetails error={error} />
      <div className="mt-4 text-left">
        <CopyDiagnostics />
      </div>
    </div>
  );
}

/** Shown in place of a form (Add item, Record sale…) that failed to render. */
export function FormError({ error, onClose }: { error: Error; onClose: () => void }) {
  return (
    <Dialog
      open
      onClose={onClose}
      title="This form ran into a problem"
      description={`It couldn’t be shown, so nothing was saved from it. ${SAVED}`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
      testId="form-error"
    >
      <ErrorDetails error={error} />
    </Dialog>
  );
}

/** Last resort, outside every provider: the app itself failed to render. */
export function AppError({ error }: { error: Error }) {
  return (
    <main className="mx-auto max-w-lg px-6 py-20 text-center" data-testid="app-error">
      <div role="alert">
        <TriangleAlert className="mx-auto size-8 text-warn-text" aria-hidden />
        <h1 className="mt-3 text-xl font-semibold">StockPilot ran into a problem</h1>
        <p className="mt-2 text-sm text-ink-2">{SAVED} Reloading usually fixes this.</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" className={buttonClass('primary', 'md')} onClick={() => window.location.reload()}>
          Reload StockPilot
        </button>
        <EmergencyBackup />
      </div>
      <ErrorDetails error={error} />
      <div className="mt-4 text-left">
        <CopyDiagnostics />
      </div>
    </main>
  );
}

/**
 * If StockPilot fails every time it opens, a backup is the way to keep your records safe (and to
 * send them to a fixed version). Offered while the records are loaded; never in a practice lesson.
 */
function EmergencyBackup() {
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  const { status: loadStatus, dataset } = store.getState();
  if (loadStatus !== 'ready' || dataset === 'practice') return null;
  const run = async () => {
    setStatus('busy');
    try {
      const { file, dataset: ds } = await store.createBackupFile();
      downloadText(`stockpilot-${ds === 'demo' ? 'demo-' : ''}backup-${fileStamp()}.json`, JSON.stringify(file), 'application/json');
      setStatus('done');
    } catch {
      setStatus('failed');
    }
  };
  return (
    <>
      <button type="button" className={buttonClass('secondary', 'md')} onClick={() => void run()} disabled={status === 'busy'} data-testid="emergency-backup">
        <Download className="size-4" aria-hidden /> Download a backup
      </button>
      <p className="w-full text-sm text-ink-2" role="status">
        {status === 'done' ? 'Backup downloaded. Keep the file somewhere safe.' : status === 'failed' ? 'The backup couldn’t be created.' : ''}
      </p>
    </>
  );
}
