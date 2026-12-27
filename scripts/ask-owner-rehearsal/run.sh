#!/usr/bin/env bash
# Rehearsal of the owner-only AI test (docs/ai/OWNER_TEST_PROPOSAL.md), entirely on this machine:
# the exact Worker bundle `wrangler deploy` would upload (worker/wrangler.ask-owner.toml), run in
# workerd through Miniflare, serving the owner's AI build of the app. Cloudflare Access and OpenAI are
# stand-ins: every request the Worker makes is intercepted, and anything unexpected fails the run.
# No key, no account, no upload, no cost. About 5 minutes (real timers: a voice block is 60 seconds).
#
#   scripts/ask-owner-rehearsal/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -d worker/node_modules ] || { echo "Run npm ci in worker/ first"; exit 1; }
echo "Building the owner's AI app (vite build --mode askai)..."
npx vite build --logLevel error --mode askai --outDir dist-ask-owner
exec npx playwright test -c scripts/ask-owner-rehearsal/playwright.config.ts --trace off "$@"
