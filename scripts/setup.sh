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
git submodule update --init 2>/dev/null || true

# Snapshot-push repair: the GitHub snapshot contains .gitmodules but
# NOT the submodule gitlinks, so a fresh clone has no submodule entries
# and `git submodule update` is a silent no-op. If the submodule
# checkouts are missing, re-add them at the pinned revisions.
if [ ! -f dependencies/forge-fhevm/foundry.toml ]; then
  echo "[repair] dependencies/forge-fhevm missing - re-adding submodule"
  rm -rf dependencies/forge-fhevm
  # -f is required: .gitignore ignores dependencies/, so a plain
  # `git submodule add` refuses with "paths are ignored".
  git submodule add -f https://github.com/zama-ai/forge-fhevm dependencies/forge-fhevm
  git -C dependencies/forge-fhevm checkout eba232440117cf17e0f45be7a337b5dd64a50635
fi
if [ ! -f dependencies/openzeppelin-confidential-contracts/foundry.toml ]; then
  echo "[repair] dependencies/openzeppelin-confidential-contracts missing - re-adding submodule"
  rm -rf dependencies/openzeppelin-confidential-contracts
  git submodule add -f https://github.com/OpenZeppelin/openzeppelin-confidential-contracts dependencies/openzeppelin-confidential-contracts
  git -C dependencies/openzeppelin-confidential-contracts checkout 6edd293165d6dc1fd29fffaa391b370b1888a70d
fi
git submodule update --init 2>/dev/null || true

echo "== Setup complete =="
echo "Next steps:"
echo "  ./scripts/check.sh     # build + test + format check"
echo "  forge build            # compile contracts"
echo "  forge test             # run tests (cleartext mock stack)"
echo "See docs/local-development.md for the full local workflow."
