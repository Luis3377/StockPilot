// What this copy of StockPilot is: version, build and channel. Defined at build time (vite.config.ts).

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
/** Commit + build time. Differs for every build, so a different value means a different version. */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
export const BUILT_AT: string = typeof __BUILT_AT__ === 'string' ? __BUILT_AT__ : '';

/** 'beta' on the private beta site; 'production' everywhere else. */
export const CHANNEL: 'beta' | 'production' = import.meta.env.VITE_CHANNEL === 'beta' ? 'beta' : 'production';

/** The beta feedback form, when one is configured for this build. Only https links are used. */
export const FEEDBACK_URL: string | null = (() => {
  const raw = (import.meta.env.VITE_FEEDBACK_URL ?? '').trim();
  return /^https:\/\/[^\s]+$/.test(raw) ? raw : null;
})();

export const ASK_ENABLED = CHANNEL === 'beta' || import.meta.env.MODE === 'askai';
