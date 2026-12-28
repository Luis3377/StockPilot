#!/usr/bin/env bash
# Price-paid guard check (docs/PRICE_PAID_GUARD.md): an older beta build and this build in tabs of
# the SAME browser profile and origin, with disposable test data. Once this build saves records an
# older build would damage, the older build must let go of them and never open them again; a
# browser that never saved such records must still open in the older build. Run from the repo root
# after `npm ci`:
#   scripts/price-paid-guard-check/run.sh [old-ref]     (default: 12e628e, the live beta)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OLD_REF="${1:-12e628e}"
WORK="$(mktemp -d)"
trap 'git -C "$REPO" worktree remove --force "$WORK/old" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
git -C "$REPO" worktree add --detach "$WORK/old" "$OLD_REF" >/dev/null
ln -s "$REPO/node_modules" "$WORK/old/node_modules"
(cd "$WORK/old" && npx vite build --logLevel error)
(cd "$REPO" && npx vite build --outDir "$WORK/new-dist" --emptyOutDir --logLevel error)
(cd "$REPO" && npx jiti scripts/price-paid-guard-check/make-backup.ts "$WORK/receipt.json")
cp "$REPO/scripts/price-paid-guard-check/check.mjs" "$WORK/check.mjs"
ln -s "$REPO/node_modules" "$WORK/node_modules"
cd "$WORK" && WORK="$WORK" node check.mjs
