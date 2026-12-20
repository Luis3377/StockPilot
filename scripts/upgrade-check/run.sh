#!/usr/bin/env bash
# Upgrade check: data saved by an older StockPilot (default: what's live on the default branch)
# must open unchanged in the current checkout, on the same origin and browser profile, and an old
# backup file must restore. Run from the repo root after `npm ci` (and `cd worker && npm ci`, for tsx):
#   scripts/upgrade-check/run.sh [old-ref]
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OLD_REF="${1:-origin/claude/stockpilot-prototype}"
WORK="$(mktemp -d)"
trap 'git -C "$REPO" worktree remove --force "$WORK/old" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
git -C "$REPO" worktree add --detach "$WORK/old" "$OLD_REF" >/dev/null
ln -s "$REPO/node_modules" "$WORK/old/node_modules"   # same runtime dependencies (React, router, icons)
(cd "$WORK/old" && npx vite build --logLevel error)
(cd "$REPO" && npx vite build --outDir "$WORK/new-dist" --emptyOutDir --logLevel error)
OLD_SRC="$WORK/old/src" "$REPO/worker/node_modules/.bin/tsx" "$REPO/scripts/upgrade-check/make-old-data.ts" > "$WORK/old-data.json"
cp "$REPO/scripts/upgrade-check/check.mjs" "$WORK/check.mjs"
ln -s "$REPO/node_modules" "$WORK/node_modules"
cd "$WORK" && WORK="$WORK" REPO="$REPO" node check.mjs
