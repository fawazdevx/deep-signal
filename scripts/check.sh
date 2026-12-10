#!/usr/bin/env bash
# DEEP SIGNAL — check.sh
# Runs forge build, forge test, and forge fmt --check, then prints a pass/fail summary.
# No secrets, no network deploys.
set -uo pipefail

cd "$(dirname "$0")/.."

results=()

run_step() {
  local name="$1"; shift
  echo "== $name =="
  if "$@"; then
    echo "[PASS] $name"
    results+=("PASS: $name")
  else
    echo "[FAIL] $name"
    results+=("FAIL: $name")
  fi
}

run_step "forge build" forge build
run_step "forge test" forge test
run_step "forge fmt --check" forge fmt --check

echo ""
echo "== Summary =="
for r in "${results[@]}"; do
  echo "  $r"
done

failed=0
for r in "${results[@]}"; do
  case "$r" in
    FAIL*) failed=1 ;;
  esac
done

if [ "$failed" -ne 0 ]; then
  echo "check.sh: FAILED (see above)"
  exit 1
fi

echo "check.sh: ALL PASSED"
