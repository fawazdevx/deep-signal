# Contract Addresses

> **Deployed on Sepolia, 2026-12-10.** Block 12310683, season 1 started (uncapped).
> Both contracts verified on Etherscan — see links below.

## Already-deployed external contracts (verified)

These are real and verified against `zama-ai/protocol-registry`
`testnet.md`:

| Contract | Address | Chain |
|---|---|---|
| cUSDTMock (ERC-7984 wrapper) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` | Sepolia (11155111) |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` | Sepolia (11155111) |

## DEEP SIGNAL contracts (deployed 2026-12-10, Sepolia)

| Contract | Sepolia address | Tx hash |
|---|---|---|
| `DeepSignalGame` | `0xF4f15A9C313767513546dD2Fa04878A6B114CbFF` | `0xcfd6d546278086027f7da639ad66dcfa4742d1c066fc5ac9f7cc5adb55ccfdd4` |
| `DeepSignalRewards` | `0xdf080a50fe94C15EDD0Ce4A9409e046abada96eD` | `0xfa4dcc509b75d22315af71b3f24d3fe6bc8ab16821de98c39e7fe6f5ee603b2f` |
| `startSeason(1, 0)` | — | `0x8dc0722b8c5c886e6b69d2c3205f27a001aad54aa7a85856a01183332e5ccdf1` |

Etherscan (both verified):
- Game: https://sepolia.etherscan.io/address/0xF4f15A9C313767513546dD2Fa04878A6B114CbFF
- Rewards: https://sepolia.etherscan.io/address/0xdf080a50fe94C15EDD0Ce4A9409e046abada96eD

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
