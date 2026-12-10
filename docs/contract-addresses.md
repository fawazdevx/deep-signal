# Contract Addresses

> **Redeployed on Sepolia, 2026-12-10 (v2, with Bronze staked tiers).** Block 12311326, season 1 started (uncapped).
> **Rewards verified on Etherscan** (2026-12-10 22:09 WAT). **Game submitted for verification** the same time (GUID `kidqdtjthqqjyl6sjsyvgk5wwvxdl9jqdzvppqxby7igmzmprs`) but was still "Pending in queue" when the `--watch` poll timed out — re-check with `forge verify-check` below, do not resubmit.

## Already-deployed external contracts (verified)

These are real and verified against `zama-ai/protocol-registry`
`testnet.md`:

| Contract | Address | Chain |
|---|---|---|
| cUSDTMock (ERC-7984 wrapper) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` | Sepolia (11155111) |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` | Sepolia (11155111) |

## DEEP SIGNAL contracts (redeployed 2026-12-10, Sepolia — v2 with Bronze staked tiers)

| Contract | Sepolia address | Tx hash |
|---|---|---|
| `DeepSignalGame` | `0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4` | `0x390171d04fd42f3c47cd7686471b207d8342a6c97cf42ce5643847f2424ba871` |
| `DeepSignalRewards` | `0x24507972Eaa0e9e14d2e35F909B284588054aCB6` | `0xc970f2f6d0f90466f773b2e046143750ad788219b5a62a9f7356257f191ab911` |
| `startSeason(1, 0)` | — | `0x0dec1e70b2038f9a417c094776b54f610288f91a3f52c4fc0a60ec4af279e928` |

Etherscan:
- Game: https://sepolia.etherscan.io/address/0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4 — verification submitted 2026-12-10 22:09 WAT, pending in queue, GUID `kidqdtjthqqjyl6sjsyvgk5wwvxdl9jqdzvppqxby7igmzmprs`
- Rewards: https://sepolia.etherscan.io/address/0x24507972Eaa0e9e14d2e35F909B284588054aCB6 — **verified**

Re-check the Game verification (wait a couple of minutes, do not resubmit):
```bash
set -a; . ./.env; set +a
forge verify-check kidqdtjthqqjyl6sjsyvgk5wwvxdl9jqdzvppqxby7igmzmprs --chain-id 11155111 --etherscan-api-key "$ETHERSCAN_API_KEY"
```

Original verification commands (already run once; Rewards verified, Game submitted):
```bash
set -a; . ./.env; set +a
forge verify-contract --chain-id 11155111 --watch 0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4 src/DeepSignalGame.sol:DeepSignalGame --constructor-args $(cast abi-encode "constructor(address)" 0x4E7B06D78965594eB5EF5414c357ca21E1554491) --etherscan-api-key "$ETHERSCAN_API_KEY"
forge verify-contract --chain-id 11155111 --watch 0x24507972Eaa0e9e14d2e35F909B284588054aCB6 src/DeepSignalRewards.sol:DeepSignalRewards --constructor-args $(cast abi-encode "constructor(address,address)" 0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4 0x4E7B06D78965594eB5EF5414c357ca21E1554491) --etherscan-api-key "$ETHERSCAN_API_KEY"
```

Superseded v1 deployment (2026-12-10, block 12310683, was verified):
- Game `0xF4f15A9C313767513546dD2Fa04878A6B114CbFF`, Rewards `0xdf080a50fe94C15EDD0Ce4A9409e046abada96eD` — do not use these addresses anymore; the frontend now reads the v2 addresses above.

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
