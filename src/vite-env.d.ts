/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
/** This build's identity (commit + build time); matches `build` in the deployed version.json. */
declare const __BUILD_ID__: string;
declare const __BUILT_AT__: string;

interface ImportMetaEnv {
  /** Scanner backend URL, or "same-origin". Unset = scanner off (production today). */
  readonly VITE_SCAN_API_URL?: string;
  readonly VITE_SCAN_TIMEOUT_MS?: string;
  /** "1" in browser-test builds only: enables test hooks such as `CrashProbe`. */
  readonly VITE_E2E_HOOKS?: string;
  /** "beta" for the private beta site (`npm run build:beta`); unset for production. */
  readonly VITE_CHANNEL?: string;
  /** Link to the beta feedback form; unset = no feedback link. */
  readonly VITE_FEEDBACK_URL?: string;
}
