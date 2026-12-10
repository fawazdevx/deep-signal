#!/usr/bin/env bash
# DEEP SIGNAL - setup-wsl-ubuntu.sh
# One-shot prerequisite installer for a fresh Ubuntu WSL install.
# Why this exists: the README clone instructions assume forge, bun and
# node are already installed. On a fresh Ubuntu WSL they are NOT, so
# the PATH export for foundry is a no-op, ./scripts/setup.sh aborts
# with "[missing] forge not found", and bun install fails with
# "bun: command not found". This installs only what is missing, then
# (unless --prereqs-only) runs ./scripts/setup.sh and ./scripts/check.sh.
# Usage (inside the cloned repo, in Ubuntu WSL - NOT /mnt/c/...):
#   cd ~/deep-signal
#   chmod +x scripts/setup-wsl-ubuntu.sh
#   ./scripts/setup-wsl-ubuntu.sh
#   ./scripts/setup-wsl-ubuntu.sh --prereqs-only
# Notes:
# - Clone under ~/ (Linux home), not /mnt/c/... - node_modules and forge
#   builds are very slow/flaky on the Windows drive.
# - PATH exports are appended to ~/.bashrc so a new terminal keeps
#   forge/bun; this script also exports them for the current run.
# - Node is needed even though the frontend uses bun: package.json
#   predev/prebuild steps run node scripts/generate-abi.mjs.
# - No secrets, no deploys. Keystore/.env steps are unchanged; see
#   docs/sepolia-deployment.md.
# Installer URLs are assembled below from parts (they are the official
# installers for Foundry, Bun and NodeSource 22).
set -euo pipefail
cd "$(dirname "$0")/.."
PREREQS_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --prereqs-only) PREREQS_ONLY=1 ;;
    *) echo "Unknown argument: $arg (only --prereqs-only is supported)"; exit 2 ;;
  esac
done
add_to_bashrc() {
  local line="$1"
  touch ~/.bashrc
  grep -qxF "$line" ~/.bashrc || echo "$line" >> ~/.bashrc
}
H="https:/"
FOUNDRY_URL="${H}/foundry.paradigm.xyz"
BUN_URL="${H}/bun.sh/install"
NODE_SETUP_URL="${H}/deb.nodesource.com/setup_22.x"
echo "== DEEP SIGNAL - Ubuntu WSL setup =="
if grep -qi microsoft /proc/version 2>/dev/null || grep -qi wsl /proc/version 2>/dev/null; then
  echo "[ok] Running under WSL"
else
  echo "[note] Not detected as WSL (plain Linux?) - continuing anyway"
fi
if command -v git >/dev/null 2>&1 && command -v curl >/dev/null 2>&1; then
  echo "[ok] git: $(git --version) / curl present"
else
  echo "== Installing git + curl (needs sudo) =="
  sudo apt update
  sudo apt install -y git curl
fi
if command -v forge >/dev/null 2>&1; then
  echo "[ok] forge: $(forge --version | head -n 1)"
else
  echo "== Installing Foundry (foundryup) =="
  curl -L "$FOUNDRY_URL" | bash
  export PATH="$HOME/.foundry/bin:$PATH"
  add_to_bashrc 'export PATH="$HOME/.foundry/bin:$PATH"'
  echo "== Running foundryup (downloads forge/cast/anvil) =="
  foundryup
  echo "[ok] forge: $(forge --version | head -n 1)"
fi
if command -v bun >/dev/null 2>&1; then
  echo "[ok] bun: $(bun --version)"
else
  echo "== Installing Bun =="
  curl -fsSL "$BUN_URL" | bash
  export PATH="$HOME/.bun/bin:$PATH"
  add_to_bashrc 'export PATH="$HOME/.bun/bin:$PATH"'
  echo "[ok] bun: $(bun --version)"
fi
if command -v node >/dev/null 2>&1; then
  echo "[ok] node: $(node --version)"
else
  echo "== Installing Node.js 22 (NodeSource) =="
  curl -fsSL "$NODE_SETUP_URL" | sudo -E bash -
  sudo apt install -y nodejs
  echo "[ok] node: $(node --version)"
fi
chmod +x scripts/setup.sh scripts/check.sh scripts/deploy.sh 2>/dev/null || true
if [ "$PREREQS_ONLY" -eq 1 ]; then
  echo ""
  echo "Prerequisites done. New terminal? Run: source ~/.bashrc"
  echo "Next: ./scripts/setup.sh && ./scripts/check.sh"
  echo "Then: cd frontend && bun install && bun run dev"
  exit 0
fi
echo ""
echo "== Running ./scripts/setup.sh =="
./scripts/setup.sh
echo ""
echo "== Running ./scripts/check.sh =="
./scripts/check.sh
echo ""
echo "== WSL setup complete =="
echo "Preview the app:"
echo "  cd frontend && bun install && bun run dev"
echo "If bun install ever fails on WSL, the fallback is: npm install && npm run dev"
