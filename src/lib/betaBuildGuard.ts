// What a private beta build must never contain. Pure (no browser or Node APIs): vite.config.ts
// calls it before building, and src/lib/betaBuildGuard.test.ts covers it.
//
// A build is a beta build when it uses `--mode beta` (npm run build:beta) or says VITE_CHANNEL=beta.
// Settings come from .env files and from the environment, and the environment wins, so each rule
// is checked on the final values.

export type BuildEnv = Record<string, string | undefined>;

/** Builds that switch paid AI on: never a beta. */
export const AI_MODES = ['askai', 'scanpreview', 'scantest', 'aiowner', 'ai-owner'];

export function isBetaBuild(mode: string, env: BuildEnv): boolean {
  return mode === 'beta' || env.VITE_CHANNEL === 'beta';
}

/** Why this build must be refused (empty: it may go ahead). Only beta builds are restricted. */
export function betaBuildProblems(mode: string, env: BuildEnv): string[] {
  if (!isBetaBuild(mode, env)) return [];
  const problems: string[] = [];
  // Both paid AI features (the scanner and "explain with AI") call the address in VITE_SCAN_API_URL.
  if ((env.VITE_SCAN_API_URL ?? '').trim()) {
    problems.push('it would turn on paid AI (VITE_SCAN_API_URL is set)');
  }
  // The AI assistant build (Ask StockPilot with AI, `--mode askai`) and the AI scanner builds
  // call paid AI through the gateway or the scanner Worker.
  if (AI_MODES.includes(mode)) {
    problems.push(`it would turn on paid AI (it is the "${mode}" build)`);
  }
  // Any gateway setting (VITE_AI_*) is for an AI build, never the beta.
  const aiSettings = Object.keys(env).filter((k) => k.startsWith('VITE_AI_') && (env[k] ?? '').trim()).sort();
  if (aiSettings.length) {
    problems.push(`it would turn on paid AI (${aiSettings.join(', ')} ${aiSettings.length === 1 ? 'is' : 'are'} set)`);
  }
  // Otherwise a beta-mode build could be relabelled as production, losing the Beta label and checks.
  if (mode === 'beta' && env.VITE_CHANNEL !== 'beta') {
    problems.push(`VITE_CHANNEL must be "beta" in a beta build (it is "${env.VITE_CHANNEL ?? ''}")`);
  }
  // Test-only hooks (crash probes) never ship to testers.
  if ((env.VITE_E2E_HOOKS ?? '').trim()) {
    problems.push('it would include test-only hooks (VITE_E2E_HOOKS is set)');
  }
  return problems;
}
