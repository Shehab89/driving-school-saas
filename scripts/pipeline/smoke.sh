#!/usr/bin/env bash
# Smoke test a deployed stage: wait until the server reports the expected
# commit, then check that the main pages answer.
# Usage: smoke.sh <base-url> <commit-sha> [max-wait-seconds]
set -euo pipefail
BASE="${1%/}"; SHA="$2"; MAX_WAIT="${3:-900}"
[ -n "$BASE" ] || { echo "::error::No server address for this stage. Put it in deploy/stages.json."; exit 1; }

echo "Waiting for $BASE to run commit $SHA ..."
deadline=$(( $(date +%s) + MAX_WAIT ))
while :; do
  body=$(curl -fsS --max-time 15 "$BASE/api/health" 2>/dev/null || true)
  running=$(printf '%s' "$body" | jq -r '.commit // empty' 2>/dev/null || true)
  ok=$(printf '%s' "$body" | jq -r '.ok // empty' 2>/dev/null || true)
  if [ "$ok" = "true" ] && [ "$running" = "$SHA" ]; then echo "Server is healthy and runs $SHA"; break; fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::After ${MAX_WAIT}s the server reports commit '${running:-none}', ok='${ok:-no answer}', not $SHA."
    exit 1
  fi
  sleep 15
done

fail=0
for path in / /login /privacy /account-deletion /student /instructor /platform /forgot; do
  code=$(curl -sS -L -o /dev/null -w '%{http_code}' --max-time 20 "$BASE$path" || echo 000)
  if [ "$code" -ge 200 ] && [ "$code" -lt 400 ]; then echo "ok   $code $path"; else echo "::error::$path answered $code"; fail=1; fi
done
# The pages must not leak server errors.
if curl -sS -L --max-time 20 "$BASE/login" | grep -qi "internal server error\|application error"; then
  echo "::error::/login shows a server error"; fail=1
fi
exit $fail
