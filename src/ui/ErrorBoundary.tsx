import { Component, type ReactNode } from 'react';
import { recordProblem } from '../lib/diagnostics';

type Props = {
  /** What to show instead of the children after one of them throws while rendering. */
  fallback: (error: Error, reset: () => void) => ReactNode;
  /** When this changes (e.g. the route), a boundary showing its fallback tries its children again. */
  resetKey?: unknown;
  /** Names the part of the app in "Copy diagnostics" (screen, form, lesson, app). */
  area?: string;
  children: ReactNode;
};

type State = { error: Error | null };

/**
 * Keeps a rendering error in one part of the app (a screen, a form, a lesson) from blanking the
 * whole page. React logs the error to the console itself. Records already saved are unaffected:
 * they're in IndexedDB, and a failed render never writes.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown) {
    recordProblem(this.props.area ?? 'app', error);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.reset();
  }

  reset = () => this.setState({ error: null });

  render() {
    return this.state.error ? this.props.fallback(this.state.error, this.reset) : this.props.children;
  }
}

/** The error's own wording, for a bug report, collapsed by default. */
export function ErrorDetails({ error }: { error: Error }) {
  return (
    <details className="mt-4 text-left text-sm text-ink-2">
      <summary className="cursor-pointer font-medium">Technical details for a bug report</summary>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-surface-2 p-3 text-xs whitespace-pre-wrap break-words" data-testid="error-details">
        {error.name}: {error.message}
      </pre>
    </details>
  );
}

/**
 * Test builds only (`VITE_E2E_HOOKS=1`, set in `.env.scantest`): throws while rendering when a browser
 * test sets `window.__stockpilotCrash` to this area, so the error screens can be checked. Normal
 * builds compile the check away.
 */
export function CrashProbe({ area }: { area: 'app' | 'screen' | 'dialog' | 'lesson' }) {
  if (import.meta.env.VITE_E2E_HOOKS === '1' && (window as { __stockpilotCrash?: string }).__stockpilotCrash === area) {
    throw new Error(`Test crash (${area})`);
  }
  return null;
}
