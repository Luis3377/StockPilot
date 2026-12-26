// What the owner-only AI test build must look like. Pure (no browser or Node APIs): vite.config.ts
// calls it before building, and src/lib/aiOwnerBuildGuard.test.ts covers it.
//
// The owner AI test is a separate copy of StockPilot with the AI features on, served by its own
// Worker (worker/wrangler.owner-test.toml) at its own address, so its records stay apart from the
// beta's and production's. A build is an owner AI test build when it uses `--mode aiowner`
// (npm run build:ai-owner) or says VITE_CHANNEL=ai-owner. The private beta's own rule (no paid AI,
// src/lib/betaBuildGuard.ts) is unchanged and still applies to every beta build.

import type { BuildEnv } from './betaBuildGuard';

export const AI_OWNER_MODE = 'aiowner';
export const AI_OWNER_CHANNEL = 'ai-owner';

export function isAiOwnerBuild(mode: string, env: BuildEnv): boolean {
  return mode === AI_OWNER_MODE || env.VITE_CHANNEL === AI_OWNER_CHANNEL;
}

/** Why this build must be refused (empty: it may go ahead). Only owner AI test builds are checked. */
export function aiOwnerBuildProblems(mode: string, env: BuildEnv): string[] {
  if (!isAiOwnerBuild(mode, env)) return [];
  const problems: string[] = [];
  if (env.VITE_CHANNEL !== AI_OWNER_CHANNEL) {
    problems.push(`VITE_CHANNEL must be "${AI_OWNER_CHANNEL}" in an owner AI test build (it is "${env.VITE_CHANNEL ?? ''}")`);
  }
  // Only its own Worker serves it, so the app can never send photos or questions to another
  // address (the live scanner Worker included) by a typo in a settings file.
  const api = (env.VITE_SCAN_API_URL ?? '').trim();
  if (api !== 'same-origin') {
    problems.push(`VITE_SCAN_API_URL must be "same-origin" (the owner test's own Worker), not "${api}"`);
  }
  if ((env.VITE_E2E_HOOKS ?? '').trim()) problems.push('it would include test-only hooks (VITE_E2E_HOOKS is set)');
  // A feedback link is for testers; this build is for the owner only.
  if ((env.VITE_FEEDBACK_URL ?? '').trim()) problems.push('it would show the testers’ feedback link (VITE_FEEDBACK_URL is set)');
  return problems;
}
