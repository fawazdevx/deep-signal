# Overview

DEEP SIGNAL is a confidential two-player naval Battleship-style game on
Ethereum Sepolia, built with Zama FHEVM. It is the first LifeOS project of
Fawaz (fullstack developer, web3/web2), built by Muse (DA).

## The idea in one paragraph

On-chain Battleship is normally unplayable as a fair game: ship placements
are public transactions, so anyone can read the board. DEEP SIGNAL fixes
this by encrypting the board. Ship positions are submitted as FHEVM
encrypted inputs, attacks are resolved homomorphically on encrypted data
(hit/miss is then revealed publicly — the board stays hidden, the
outcome does not), and the SONAR count is revealed only to the scanner
through FHEVM's ACL and user-decryption flow. The battlefield — matches,
turns, outcomes — is public. The fleet is not.

## Tagline

> **The battlefield is public. The fleet is not.**

## At a glance

| Item | Detail |
|---|---|
| Players | 2 per match |
| Board | 5×5, 3 ships per player |
| Turns | 1 attack per turn, alternating |
| Special ability | SONAR PULSE — 2 charges per player, scans one row and returns the count of enemy ships in it (0–3), scanner only |
| Win | Find all 3 enemy ships |
| Draw | After 12 attacks each, no winner |
| Modes | Practice (free) and Ranked (XP + cUSDT rewards) |
| Chain | Ethereum Sepolia (chain id 11155111) |
| Privacy stack | Zama FHEVM 0.11.1 |
| Reward token | cUSDTMock (ERC-7984 confidential token) |
| Contract toolchain | Foundry 1.10.1 (`forge` / `cast` / `anvil`), solc 0.8.27, Cancun |
| Frontend | React + TypeScript + Vite + Tailwind |
| Status | Contracts landed (`forge test` 49/49); **not yet deployed to Sepolia** |

## What makes it different

1. **Confidential by construction.** The core game state (ship positions)
   is encrypted, not merely hidden behind a commit-reveal scheme or an
   off-chain server.
2. **Verifiable fairness.** Attack resolution happens on-chain over
   encrypted data, so neither player — nor an observer — can peek or
   rewrite the result.
3. **Confidential rewards.** Winnings are paid in ERC-7984 confidential
   tokens; balances and transfer amounts are not public.
4. **Real FHEVM, real Foundry.** The contracts use the officially supported
   Foundry + FHEVM path (Zama's fhevm-react-template, `forge-fhevm`
   `FhevmTest`), not a hand-rolled mock.

## Repo map

| Path | Contents |
|---|---|
| `src/` | Game contracts: `DeepSignalGame.sol`, `DeepSignalRewards.sol` (landed, 49 tests) |
| `test/` | Foundry tests (cleartext mock stack) |
| `script/` | Deploy script `Deploy.s.sol` (landed; writes `deployments/<chainId>.json`) |
| `frontend/` | React + TS + Vite + Tailwind app (separate builder) |
| `docs/` | This documentation |
| `deployments/` | Address manifest (`sepolia.json`, currently empty) |
| `scripts/` | Shell helpers (`setup.sh`, `check.sh`) |

## Where to go next

- Rules: [gameplay-rules.md](gameplay-rules.md)
- Why encryption matters: [why-confidentiality.md](why-confidentiality.md)
- System design: [architecture.md](architecture.md)
- Deploying: [sepolia-deployment.md](sepolia-deployment.md)
- Limitations: [known-limitations.md](known-limitations.md)
- Demo: [demo-script.md](demo-script.md)
