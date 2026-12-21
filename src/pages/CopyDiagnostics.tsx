import { useId, useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { store } from '../data/store';
import { scannerEnabled } from '../ai/config';
import { APP_VERSION, BUILD_ID, BUILT_AT, CHANNEL } from '../lib/buildInfo';
import { buildDiagnostics, recentProblems } from '../lib/diagnostics';
import { installContext } from '../lib/platform';
import { Button } from '../ui/Button';

/** Gathers the diagnostics text from the running app. Never throws: it's used on error screens too. */
export function collectDiagnostics(): string {
  try {
    const st = store.getState();
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    return buildDiagnostics({
      version: APP_VERSION,
      build: BUILD_ID,
      builtAt: BUILT_AT,
      channel: CHANNEL,
      scanner: scannerEnabled,
      settings: st.settings,
      dataset: st.dataset,
      storageKind: st.storageKind,
      persistGranted: st.persistGranted,
      data: st.data,
      env: {
        userAgent: nav?.userAgent ?? 'unknown',
        language: nav?.language ?? 'unknown',
        viewport: `${window.innerWidth}×${window.innerHeight}`,
        screen: `${window.screen.width}×${window.screen.height} @${window.devicePixelRatio}x`,
        installed: installContext() === 'ios-home-screen' || window.matchMedia?.('(display-mode: standalone)').matches === true,
        online: nav?.onLine ?? true,
        utcOffsetMinutes: new Date().getTimezoneOffset(),
        darkScheme: window.matchMedia?.('(prefers-color-scheme: dark)').matches === true,
      },
      problems: recentProblems(),
      now: new Date(),
    });
  } catch (e) {
    return `StockPilot diagnostics could not be gathered (${e instanceof Error ? e.name : 'error'}). Version ${APP_VERSION}, build ${BUILD_ID}.`;
  }
}

/**
 * "Copy diagnostics" with a preview of exactly what's copied. Reports its result inline (not with a
 * toast) so it also works on the full-page error screen.
 */
export function CopyDiagnostics({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const previewId = useId();

  const copy = async () => {
    const value = collectDiagnostics();
    setText(value);
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('manual'); // Clipboard blocked: the text is shown, selected, for copying by hand.
    }
  };

  return (
    <div className="space-y-2" data-testid="copy-diagnostics">
      <div className="flex flex-wrap items-center gap-2">
        <Button size={size} icon={<ClipboardCopy className="size-4" />} onClick={() => void copy()}>
          Copy diagnostics
        </Button>
        <button type="button" className="text-sm font-medium text-accent-text underline" aria-expanded={text !== null} aria-controls={previewId} onClick={() => setText((t) => (t === null ? collectDiagnostics() : null))}>
          {text === null ? 'See what’s included' : 'Hide'}
        </button>
      </div>
      <p className="text-sm text-ink-2" role="status">
        {status === 'copied' ? 'Copied. Paste it into your feedback or bug report.' : status === 'manual' ? 'Your browser didn’t allow copying. Select the text below and copy it.' : ''}
      </p>
      {text !== null && (
        <textarea
          id={previewId}
          readOnly
          aria-label="Diagnostics"
          data-testid="diagnostics-text"
          className="h-56 w-full rounded-xl border border-line bg-surface-2 p-3 font-mono text-xs text-ink"
          value={text}
          ref={(el) => {
            if (el && status === 'manual') el.select();
          }}
        />
      )}
      <p className="text-xs text-muted">Version, browser, settings and how many records you have. Never their names, notes, prices or amounts.</p>
    </div>
  );
}
