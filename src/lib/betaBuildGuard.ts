// What a private beta build must never contain. Pure (no browser or Node APIs): vite.config.ts
// calls it before building, and src/lib/betaBuildGuard.test.ts covers it.
//
// A build is a beta build when it uses `--mode beta` (npm run build:beta) or says VITE_CHANNEL=beta.
// Settings come from .env files and from the environment, and the environment wins, so each rule
// is checked on the final values.

export type BuildEnv = Record<string, string | undefined>;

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
