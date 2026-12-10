# Deployments

This directory holds the deployment record for DEEP SIGNAL.

## Files

| File | Purpose |
|---|---|
| `sepolia.json` | Address manifest for the Sepolia deployment. **All addresses are currently `null` — the game has not been deployed.** It mirrors the schema `script/Deploy.s.sol` writes to `deployments/<chainId>.json` (`deployments/11155111.json` on Sepolia): flat keys `game`, `rewards`, `token`, `underlying`, `deployer`, `chainId`, `seasonId`. Filled in by Fawaz after running the deploy runbook. |
| `LOCAL.md` | Notes on deploying to a local anvil chain. |
| `README.md` | This file. |

## How addresses get here

1. Fawaz deploys from his PC — see
   [`../docs/sepolia-deployment.md`](../docs/sepolia-deployment.md).
2. The `forge script` output gives the deployed addresses.
3. They are recorded in `sepolia.json` and in
   [`../docs/contract-addresses.md`](../docs/contract-addresses.md).
4. The frontend reads the addresses from here (via env vars) — see
   [`../docs/frontend-deployment.md`](../docs/frontend-deployment.md).

## Already-deployed external contracts

These are **not** DEEP SIGNAL contracts — they are Zama's Sepolia
testnet tokens, verified against `zama-ai/protocol-registry`
`testnet.md`:

| Contract | Address |
|---|---|
| cUSDTMock (ERC-7984 wrapper) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` |

They are recorded in the deploy manifest (`deployments/11155111.json`,
written by the script at deploy time) for convenience. They are also
constants in `script/Deploy.s.sol` (`SEPOLIA_CUSDT_WRAPPER`,
`SEPOLIA_USDT_MOCK`).
