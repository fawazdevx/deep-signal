#!/usr/bin/env bash
# DEEP SIGNAL — setup.sh
# Checks the toolchain, installs dependencies, initialises submodules.
# Does NOT deploy anything and touches no secrets.
set -euo pipefail

cd "$(dirname "$0")/.."

fail=0

echo "== DEEP SIGNAL setup =="

if command -v forge >/dev/null 2>&1; then
  echo "[ok] forge: $(forge --version | head -n 1)"
else
  echo "[missing] forge not found. Install Foundry (https://book.getfoundry.sh/getting-started/installation) then re-run."
  fail=1
fi

if command -v cast >/dev/null 2>&1; then
  echo "[ok] cast: $(cast --version | head -n 1)"
else
  echo "[missing] cast not found (comes with Foundry)."
  fail=1
fi

if command -v node >/dev/null 2>&1; then
  echo "[ok] node: $(node --version)"
else
  echo "[warn] node not found. Needed only for the frontend (frontend/); contract work can continue."
fi

if [ "$fail" -ne 0 ]; then
  echo "Setup aborted: missing required tools."
  exit 1
fi

echo "== Installing Soldeer dependencies =="
forge soldeer install

echo "== Initialising git submodules (forge-fhevm, openzeppelin-confidential-contracts) =="
git submodule update --init

echo "== Setup complete =="
echo "Next steps:"
echo "  ./scripts/check.sh     # build + test + format check"
echo "  forge build            # compile contracts"
echo "  forge test             # run tests (cleartext mock stack)"
echo "See docs/local-development.md for the full local workflow."
