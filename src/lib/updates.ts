// "A new version is available": open copies of StockPilot check the site's version.json (written by
// every build) now and then, and offer a reload when it names a different build. The request is
// to the app's own site, carries nothing about your records, and is skipped in development.

import { useSyncExternalStore } from 'react';
import { BUILD_ID } from './buildInfo';

export interface RemoteVersion {
  version: string;
  build: string;
}

/** Reads a version.json body. Anything else (an error page, a sign-in page, bad JSON) is null. */
export function parseVersionFile(text: string): RemoteVersion | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== 'StockPilot' || typeof r.build !== 'string' || !r.build || typeof r.version !== 'string') return null;
  return { version: r.version, build: r.build };
}

/** True when the site serves a different build from the one running here. */
export function isDifferentBuild(remote: RemoteVersion | null, current: string = BUILD_ID): boolean {
  return remote !== null && remote.build !== current;
}

type State = { available: RemoteVersion | null; dismissed: string | null };
let state: State = { available: null, dismissed: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};

export async function checkForUpdate(fetchImpl: typeof fetch = fetch): Promise<RemoteVersion | null> {
  try {
    const res = await fetchImpl(`./version.json?t=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    const remote = parseVersionFile(await res.text());
    if (isDifferentBuild(remote)) set({ available: remote });
    return remote;
  } catch {
    return null; // Offline, or the site is unreachable: try again later.
  }
}

const FIRST_CHECK_MS = 2_000;
const EVERY_MS = 30 * 60_000;
const ON_RETURN_AFTER_MS = 5 * 60_000;
let started = false;

/** Starts the periodic check (once). Production builds only. */
export function startUpdateChecks(): void {
  if (started || !import.meta.env.PROD || typeof window === 'undefined') return;
  started = true;
  let last = 0;
  const run = () => {
    last = Date.now();
    void checkForUpdate();
  };
  window.setTimeout(run, FIRST_CHECK_MS);
  window.setInterval(run, EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - last > ON_RETURN_AFTER_MS) run();
  });
  window.addEventListener('online', run);
}

/** The newer version on offer, unless the person chose "Later" for it. */
export function useUpdateAvailable(): RemoteVersion | null {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  return s.available && s.available.build !== s.dismissed ? s.available : null;
}

export function dismissUpdate(): void {
  set({ dismissed: state.available?.build ?? null });
}
