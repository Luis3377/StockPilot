import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useAppState } from '../data/store';
import { dismissUpdate, useUpdateAvailable } from '../lib/updates';

const barButton = 'shrink-0 rounded-lg px-2.5 py-1 text-sm font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current';

/**
 * Tells you when a newer StockPilot is available, or when another tab runs a different version
 * (two versions saving the same records can overwrite each other).
 */
export function UpdateBanner() {
  const update = useUpdateAvailable();
  const otherVersion = useAppState((s) => s.otherVersion);

  if (otherVersion === 'older') {
    return (
      <div className="flex items-start justify-center gap-2 bg-warn px-4 py-2 text-sm text-black" role="alert" data-testid="other-version-warning">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <strong>An older version of StockPilot is open in another tab.</strong> Close or reload that tab before making changes, so it can’t save over your newer records.
        </p>
      </div>
    );
  }
  if (!update && otherVersion !== 'newer') return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-accent px-4 py-2 text-sm text-accent-ink" role="status" data-testid="update-banner">
      <span className="flex items-center gap-2">
        <RefreshCw className="size-4 shrink-0" aria-hidden />
        {otherVersion === 'newer' ? 'A newer version of StockPilot is open in another tab.' : 'A new version of StockPilot is available.'} Reload to use it.
      </span>
      <span className="flex gap-1">
        <button type="button" className={`${barButton} ring-1 ring-white`} onClick={() => window.location.reload()}>
          Reload
        </button>
        {otherVersion !== 'newer' && (
          <button type="button" className={barButton} onClick={dismissUpdate}>
            Later
          </button>
        )}
      </span>
    </div>
  );
}
