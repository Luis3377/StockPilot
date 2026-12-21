#!/usr/bin/env bash
# Version guard check: the Oct 2026 release and this build open in two tabs of the SAME browser
# profile and origin (as during a real update), with disposable test data. The old tab must never
# be able to save over the new version's records. Run from the repo root after `npm ci`:
#   scripts/version-guard-check/run.sh [old-ref]
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OLD_REF="${1:-origin/claude/stockpilot-prototype}"
WORK="$(mktemp -d)"
trap 'git -C "$REPO" worktree remove --force "$WORK/old" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
git -C "$REPO" worktree add --detach "$WORK/old" "$OLD_REF" >/dev/null
ln -s "$REPO/node_modules" "$WORK/old/node_modules"
(cd "$WORK/old" && npx vite build --logLevel error)
(cd "$REPO" && npx vite build --outDir "$WORK/new-dist" --emptyOutDir --logLevel error)
cp "$REPO/scripts/version-guard-check/check.mjs" "$WORK/check.mjs"
ln -s "$REPO/node_modules" "$WORK/node_modules"
cd "$WORK" && WORK="$WORK" node check.mjs
