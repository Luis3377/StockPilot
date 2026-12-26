/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json' with { type: 'json' };
import { betaBuildProblems } from './src/lib/betaBuildGuard';
import { aiOwnerBuildProblems } from './src/lib/aiOwnerBuildGuard';

/** Identifies one build: the commit plus when it was built. A running copy compares it with the site's version.json. */
function buildId(builtAt: Date): string {
  let commit = 'local';
  try {
    commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || commit;
  } catch {
    // Not a git checkout (e.g. a source archive): the time alone identifies the build.
  }
  return `${commit}-${builtAt.getTime().toString(36)}`;
}

/** Writes version.json next to index.html, so open copies of the app can tell a newer version was deployed. */
function versionFile(info: { version: string; build: string; builtAt: string }): Plugin {
  return {
    name: 'stockpilot-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ app: 'StockPilot', ...info })}\n` });
    },
  };
}

// `base: './'` keeps the build portable: it works from any static host or sub-path
// (GitHub Pages, Netlify, Cloudflare Pages…) because routing is hash-based.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // The private beta runs with paid AI off (src/lib/betaBuildGuard.ts): refuse any beta build that
  // would turn it on, however VITE_CHANNEL is set.
  const problems = betaBuildProblems(mode, env);
  if (problems.length) throw new Error(`The beta build was refused: ${problems.join('; ')}.`);
  // The owner-only AI test talks only to its own Worker (src/lib/aiOwnerBuildGuard.ts).
  const ownerProblems = aiOwnerBuildProblems(mode, env);
  if (ownerProblems.length) throw new Error(`The owner AI test build was refused: ${ownerProblems.join('; ')}.`);
  const builtAt = new Date();
  const info = { version: pkg.version, build: buildId(builtAt), builtAt: builtAt.toISOString() };
  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(info.version),
      __BUILD_ID__: JSON.stringify(info.build),
      __BUILT_AT__: JSON.stringify(info.builtAt),
    },
    plugins: [react(), tailwindcss(), versionFile(info)],
    // Screens are loaded on first visit (React.lazy in src/App.tsx). The entry chunk is the first load:
    // ~870 kB of JS, ~265 kB gzip (Dec 2026; it was 1.3 MB / 369 kB before splitting). The limit warns
    // if it grows past that.
    build: { chunkSizeWarningLimit: 900 },
    test: {
      include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
      environment: 'node',
    },
  };
});
