#!/usr/bin/env bash
# DEEP SIGNAL — Sepolia deploy wrapper.
# Fawaz deploys on his PC; this VM never deploys and holds no keys.
#
# Template requested by Fawaz (adapted to DEEP SIGNAL):
#   forge script script/UpgradeNexora.s.sol:UpgradeNexoraEscrow \
#       --rpc-url $BASE_SEPOLIA_RPC_URL \
#       --chain-id $BASE_SEPOLIA_CHAIN_ID \
#       --account deploytestKey \
#       --sender $OWNER_ADDRESS \
#       --broadcast \
#       -vvv
#
# Adaptation — read this before changing it:
# - Script/contract is script/Deploy.s.sol:Deploy, NOT
#   UpgradeNexora.s.sol:UpgradeNexoraEscrow (that is a different
#   project). DEEP SIGNAL deploys DeepSignalGame + DeepSignalRewards.
# - Chain is Ethereum Sepolia (11155111), NOT Base Sepolia (84532).
#   So the RPC var is $SEPOLIA_RPC_URL and --chain-id is 11155111,
#   not $BASE_SEPOLIA_RPC_URL / $BASE_SEPOLIA_CHAIN_ID. The live
#   cUSDTMock wrapper in script/Deploy.s.sol is the Ethereum Sepolia
#   one; it would be wrong on Base Sepolia.
# - Keystore account defaults to `deployer`. If your keystore entry
#   is named `deploytestKey`, set DEPLOY_ACCOUNT=deploytestKey
#   (or pass it as $1). Never put a private key in .env or here.
#
# Usage on the deploy machine:
#   cp .env.example .env   # fill SEPOLIA_RPC_URL, OWNER_ADDRESS, ETHERSCAN_API_KEY
#   cast wallet import deployer --interactive   # once
#   ./scripts/deploy.sh
#   # or, with a different keystore name:
#   DEPLOY_ACCOUNT=deploytestKey ./scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

# Load .env if present (deploy machine only; never committed).
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

: "${SEPOLIA_RPC_URL:?Set SEPOLIA_RPC_URL in .env (Ethereum Sepolia RPC, e.g. Infura/Alchemy)}"
: "${OWNER_ADDRESS:?Set OWNER_ADDRESS in .env (deployer wallet address, 0x...)}"

ACCOUNT="${DEPLOY_ACCOUNT:-${1:-deployer}}"

forge script script/Deploy.s.sol:Deploy \
    --rpc-url "$SEPOLIA_RPC_URL" \
    --chain-id 11155111 \
    --account "$ACCOUNT" \
    --sender "$OWNER_ADDRESS" \
    --broadcast \
    --verify \
    -vvv
