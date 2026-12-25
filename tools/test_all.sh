#!/bin/bash
# Runs every browser suite, 3 at a time, and prints only what matters.
# usage: tools/test_all.sh [log folder]   (from the repo root, after a build)
cd "$(dirname "$0")/.." || exit 1
export NODE_PATH="${NODE_PATH:-$(npm root -g)}" LOGS="${1:-$(mktemp -d)}"
mkdir -p "$LOGS"; export SHOTS="${SHOTS:-$LOGS}"
ls tests/*.js | xargs -P "${JOBS:-3}" -I{} sh -c 'n=$(basename {} .js); timeout 400 node {} > "$LOGS/$n.log" 2>&1; echo "$n $?" > "$LOGS/$n.exit"'
echo "passed checks: $(cat "$LOGS"/*.log | grep -c '^PASS')   suites: $(ls "$LOGS"/*.exit | wc -l)"
bad=$(cat "$LOGS"/*.exit | grep -v ' 0$')
if [ -n "$bad" ]; then echo "FAILED SUITES:"; echo "$bad"; grep -A1 '^FAIL ' "$LOGS"/*.log | cut -c1-300; exit 1; fi
echo "ALL GREEN"
