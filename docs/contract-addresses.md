# Contract Addresses

> **Not deployed.** There are no Sepolia contract addresses yet. This
> file and `deployments/sepolia.json` are the manifest template to be
> filled in when Fawaz deploys from his PC. Do not fill in addresses
> from memory or guesswork.

## Already-deployed external contracts (verified)

These are real and verified against `zama-ai/protocol-registry`
`testnet.md`:

| Contract | Address | Chain |
|---|---|---|
| cUSDTMock (ERC-7984 wrapper) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` | Sepolia (11155111) |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` | Sepolia (11155111) |

## DEEP SIGNAL contracts (not deployed)

| Contract | Sepolia address | Deployed by | Tx hash |
|---|---|---|---|
| `DeepSignalGame` | — | — | — |
| `DeepSignalRewards` | — | — | — |

## Manifest

The deploy script writes the machine-readable manifest to
`deployments/<chainId>.json` (`deployments/11155111.json` on Sepolia)
with flat keys `game`, `rewards`, `token`, `underlying`, `deployer`,
`chainId`, `seasonId`. [`../deployments/sepolia.json`](../deployments/sepolia.json)
mirrors that schema for Sepolia. All game/vault address fields are
`null` until deployment. The deploy runbook is
[sepolia-deployment.md](sepolia-deployment.md).

## How to update this file after deploy

1. Run the deploy (see runbook).
2. Copy the deployed addresses from the `forge script` output into
   `deployments/sepolia.json`.
3. Update the table above with the real addresses, deployer, and tx
   hashes.
4. Verify each address on Sepolia Etherscan and note the verification
   status.
5. Commit.
