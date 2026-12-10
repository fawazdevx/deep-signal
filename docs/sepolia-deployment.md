# Sepolia Deployment

> **Deployment is Fawaz's job, on his PC, after cloning from GitHub.**
> This VM does not deploy, does not hold keys, and does not push.
> Nothing in this repo claims a Sepolia deployment has happened — the
> addresses in `deployments/sepolia.json` are all `null` until this
> runbook is executed for real.

## Prerequisites (Fawaz's PC)

- Foundry 1.10.1 (`forge --version` to confirm).
- Git, Node.js 18+.
- A Sepolia RPC URL (Infura or Alchemy).
- An Etherscan API key (for `--verify`).
- Sepolia ETH in the deployer wallet (for gas).
- The repo cloned from GitHub (requires the push blocker to be resolved
  first — see [known-limitations.md](known-limitations.md)).

## Step 1 — Clone and set up

```bash
git clone https://github.com/fawazdevx/deep-signal.git
cd deep-signal
./scripts/setup.sh
./scripts/check.sh        # must pass before deploying
```

## Step 2 — Import the deployer key (Foundry keystore)

**Never put a raw private key in `.env` or in a command line.** Use the
Foundry keystore:

```bash
cast wallet import deployer --interactive
```

This prompts for the private key once and stores it encrypted in
`~/.foundry/keystore`. Verify it:

```bash
cast wallet list
cast wallet address --account deployer
```

## Step 3 — Configure environment

```bash
cp .env.example .env
```

Fill in:

```dotenv
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/<YOUR_INFURA_API_KEY>
OWNER_ADDRESS=<YOUR_DEPLOYER_WALLET_ADDRESS>
DEPLOY_ACCOUNT=deployer
ETHERSCAN_API_KEY=<YOUR_ETHERSCAN_API_KEY>
```

`.env` is git-ignored. Never commit it.

## Step 4 — Deploy

Use the wrapper, which follows the deploy-command template Fawaz gave
(`--rpc-url … --chain-id … --account … --sender … --broadcast -vvv`),
adapted to DEEP SIGNAL — see `scripts/deploy.sh` for the full note:

```bash
./scripts/deploy.sh
# or, directly:
forge script script/Deploy.s.sol:Deploy \
  --rpc-url $SEPOLIA_RPC_URL \
  --chain-id 11155111 \
  --account deployer \
  --sender $OWNER_ADDRESS \
  --broadcast \
  --verify \
  -vvv
# If your keystore entry is named deploytestKey:
#   DEPLOY_ACCOUNT=deploytestKey ./scripts/deploy.sh
```

Template adaptation — important: the template Fawaz pasted named
`script/UpgradeNexora.s.sol:UpgradeNexoraEscrow` with
`$BASE_SEPOLIA_RPC_URL` / `$BASE_SEPOLIA_CHAIN_ID` and account
`deploytestKey`. That is a different project / chain. For DEEP SIGNAL
the script is `script/Deploy.s.sol:Deploy`, the chain is Ethereum
Sepolia (11155111, not Base Sepolia 84532), and the RPC var is
`$SEPOLIA_RPC_URL`. The live cUSDTMock wrapper in the deploy script
is the Ethereum Sepolia one and would be wrong on Base Sepolia.
If you really want a Base Sepolia deployment, that needs a separate
verification pass — do not just swap the RPC URL.

Notes:

- `--account deployer` uses the keystore entry from Step 2.
- `--broadcast` sends the transactions; without it, the script only
  simulates.
- `--verify` verifies the contracts on Etherscan using
  `ETHERSCAN_API_KEY`.
- The deploy script is `script/Deploy.s.sol` (landed, commit
  `3e1416a`). On Sepolia it uses the live cUSDTMock wrapper; on any
  other chain it deploys mock USDTMock + mock cUSDTMock wrapper.
  It deploys `DeepSignalGame`, then `DeepSignalRewards(game, token)`,
  starts season 1 uncapped, and writes the manifest to
  `deployments/<chainId>.json` (`deployments/11155111.json` on
  Sepolia).
- Save the full output: it contains the deployed addresses and the
  transaction hashes.

## Step 5 — Record the addresses

The deploy script writes `deployments/11155111.json` with flat keys
`game`, `rewards`, `token`, `underlying`, `deployer`, `chainId`,
`seasonId`. Mirror those values into `deployments/sepolia.json`
(same schema) and update [contract-addresses.md](contract-addresses.md)
with the real deployed addresses, deployer, and tx hashes (from the
`forge script` output / `broadcast/`). Commit the updated manifest.

## Step 6 — Fund the reward vault

The sponsor funds the vault with cUSDTMock (see
[p2e-rewards.md](p2e-rewards.md) for the full flow). Summary:

1. Wrap USDTMock into cUSDTMock via the wrapper's `wrap(to, amount)`
   (approve the underlying USDTMock first), or receive cUSDTMock from
   the Zama testnet faucet / registry flow (exact acquisition steps
   to be verified on Fawaz's PC).
2. `token.setOperator(vaultAddress, until)` — authorise the vault.
3. Call `DeepSignalRewards.fundFromSponsor(encryptedAmount,
   inputProof)` with the amount encrypted for the **vault** as user
   and the **token** as target
   (`encryptUint64(amount, vaultAddress, tokenAddress)`).

The verified token addresses:

| Token | Address |
|---|---|
| cUSDTMock | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` |
| USDTMock | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` |

## Step 7 — Verify on Sepolia (manual walkthrough)

1. Confirm contracts are verified on Etherscan (Sepolia).
2. Play a full Practice match end to end via the frontend.
3. Play a Ranked match; confirm XP accrues and a milestone claim works.
4. Confirm decryption works with real Gateway/KMS latency (expect
   async, not instant).
5. Confirm a SONAR PULSE reveals only to the scanner.
6. Record gas costs and any issues in
   [known-limitations.md](known-limitations.md).

## Rollback / redeploy

- There is no upgrade proxy in the current design: `script/Deploy.s.sol`
  deploys both contracts directly. A redeploy means new addresses and
  a fresh `deployments/sepolia.json`.
- If a deploy fails mid-broadcast, check `broadcast/` output
  (`broadcast/` is git-ignored) and re-run; `forge script` resumes
  from the saved broadcast state where possible.

## Checklist

- [ ] `./scripts/check.sh` passes locally
- [ ] Keystore entry `deployer` imported
- [ ] `.env` filled, not committed
- [ ] Deploy broadcast succeeds
- [ ] Etherscan verification succeeds
- [ ] `deployments/sepolia.json` filled in and committed
- [ ] Vault funded with cUSDTMock
- [ ] Manual Sepolia walkthrough done
