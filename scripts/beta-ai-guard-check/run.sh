#!/usr/bin/env bash
# Proves with real builds that a private beta build refuses paid AI, however the setting arrives:
# environment, .env.local, .env.beta.local, a VITE_CHANNEL override, or `npm run build:beta` itself.
# Uses a made-up address (example.invalid) and builds into a temporary folder; nothing is deployed
# or contacted. Run from the repo root after `npm ci`:  scripts/beta-ai-guard-check/run.sh
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT="$(mktemp -d)"
FAKE='https://example.invalid'
CREATED=()
cleanup() { for f in "${CREATED[@]:-}"; do [ -n "$f" ] && rm -f "$f"; done; rm -rf "$OUT"; }
trap cleanup EXIT
for f in .env.local .env.beta.local; do
  if [ -e "$f" ]; then echo "Stopping: $f already exists (this check would need to replace it)."; exit 2; fi
done

FAILED=0
pass() { echo "  ok    $1"; }
fail() { echo "  FAIL  $1"; FAILED=1; }

# expect_refused <label> <command…>: the build must fail with the guard's message and write nothing.
expect_refused() {
  local label="$1"; shift
  local dir="$OUT/$(echo "$label" | tr -c 'a-z0-9' '-')"
  if "$@" --outDir "$dir" > "$OUT/log" 2>&1; then fail "$label: the build went ahead"; return; fi
  if ! grep -q 'The beta build was refused' "$OUT/log"; then fail "$label: failed for another reason"; tail -5 "$OUT/log"; return; fi
  if [ -d "$dir" ] && [ -n "$(ls -A "$dir")" ]; then fail "$label: refused, but files were written"; return; fi
  if grep -q "$FAKE" "$OUT/log"; then fail "$label: the message repeats the AI address"; return; fi
  pass "$label: refused ($(grep -o 'refused: [^.]*' "$OUT/log" | head -1))"
}

vite() { npx vite build --logLevel error "$@"; }

echo "Beta build: paid AI must be refused"
if vite --mode beta --outDir "$OUT/ok" > "$OUT/log" 2>&1 && [ -f "$OUT/ok/version.json" ]; then
  pass "the normal beta build succeeds and writes version.json"
else
  fail "the normal beta build failed"; tail -5 "$OUT/log"
fi
if grep -rqE 'example\.invalid|scan\.test|workers\.dev' "$OUT/ok"; then fail "the normal beta build contains an AI address"; else pass "the normal beta build contains no AI address"; fi

expect_refused "AI address in the environment" env VITE_SCAN_API_URL="$FAKE" npx vite build --logLevel error --mode beta
expect_refused "AI address with VITE_CHANNEL=production (SP-016)" env VITE_CHANNEL=production VITE_SCAN_API_URL="$FAKE" npx vite build --logLevel error --mode beta
expect_refused "VITE_CHANNEL=production alone in a beta build" env VITE_CHANNEL=production npx vite build --logLevel error --mode beta
expect_refused "VITE_CHANNEL=beta with an AI address in production mode" env VITE_CHANNEL=beta VITE_SCAN_API_URL="$FAKE" npx vite build --logLevel error
expect_refused "test-only hooks in a beta build" env VITE_E2E_HOOKS=1 npx vite build --logLevel error --mode beta
expect_refused "the AI assistant build labelled beta" env VITE_CHANNEL=beta npx vite build --logLevel error --mode askai
expect_refused "an AI gateway setting in a beta build" env VITE_AI_GATEWAY=/api/ai npx vite build --logLevel error --mode beta

for f in .env.local .env.beta.local; do
  CREATED+=("$f")
  printf 'VITE_SCAN_API_URL=%s\n' "$FAKE" > "$f"
  expect_refused "AI address in $f" npx vite build --logLevel error --mode beta
  rm -f "$f"
done

# The npm script the deploy workflow runs (typecheck first, then the build into dist-beta).
if env VITE_SCAN_API_URL="$FAKE" npm run build:beta > "$OUT/log" 2>&1; then
  fail "npm run build:beta went ahead with an AI address"
elif grep -q 'The beta build was refused' "$OUT/log"; then
  pass "npm run build:beta with an AI address: refused"
else
  fail "npm run build:beta failed for another reason"; tail -5 "$OUT/log"
fi

if [ "$FAILED" = 0 ]; then echo "BETA AI GUARD CHECK PASSED"; else echo "BETA AI GUARD CHECK FAILED"; fi
exit "$FAILED"
