# DEEP SIGNAL

> **The battlefield is public. The fleet is not.**

DEEP SIGNAL is a confidential two-player naval Battleship-style game on
Ethereum Sepolia, built with Zama FHEVM. Every ship position, every attack
result, and every reward balance stays encrypted on-chain — visible only to
the players who are allowed to see it. The board is public; the fleet is not.

- **Play it:** https://deep-signal-ten.vercel.app (Sepolia testnet)
- **Status:** deployed on Sepolia and both contracts verified on
  Etherscan — `DeepSignalGame`
  [`0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4`](https://sepolia.etherscan.io/address/0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4),
  `DeepSignalRewards`
  [`0x24507972Eaa0e9e14d2e35F909B284588054aCB6`](https://sepolia.etherscan.io/address/0x24507972Eaa0e9e14d2e35F909B284588054aCB6).
  `forge test` passes **68/68**. Full manifest:
  [`docs/contract-addresses.md`](docs/contract-addresses.md).
- **Toolchain:** Foundry 1.10.1 (`forge` / `cast` / `anvil`), solc 0.8.27,
  Cancun, Zama FHEVM 0.11.1.
- **Frontend:** React + TypeScript + Vite + Tailwind (separate builder,
  `frontend/`).

## How it plays

Two players, a 5×5 board each, 3 ships each. One attack per turn.

| Rule | Detail |
|---|---|
| Board | 5×5 grid, 25 cells, ships placed by the player |
| Ships | 3 per player |
| Turns | 1 attack per turn, alternating |
| SONAR PULSE | 2 charges per player; scans one row (0–4) and returns the count of enemy ships in that row (0–3), visible only to the scanner |
| Win | Find all 3 enemy ships |
| Draw | After 12 attacks each with no winner |
| Modes | Practice (free, no rewards) and Ranked (SIGNAL XP + cUSDT rewards) |

### SIGNAL XP (Ranked only)

| Event | XP |
|---|---|
| Complete a ranked match | +5 |
| Win | +20 |
| Loss | +5 |
| Draw | +8 |

**Milestones:** 100 / 200 / 300 / 500 XP unlock 1 / 2 / 3 / 5 confidential
cUSDTMock reward claims. Rewards are paid in cUSDTMock (ERC-7984
confidential token) from a sponsor-funded reward vault.

Full rules: [`docs/gameplay-rules.md`](docs/gameplay-rules.md).
Why the encryption matters: [`docs/why-confidentiality.md`](docs/why-confidentiality.md).

## Why confidentiality matters

Classic on-chain Battleship is broken by design: every ship placement is a
public transaction, so anyone can read the board and cheat. DEEP SIGNAL
encrypts ship positions with Zama FHEVM, so:

- Ship placements are submitted as **encrypted inputs** — the chain never
  sees a plaintext coordinate.
- Hit / miss results are computed **homomorphically** on encrypted data
  and revealed **publicly** via FHEVM public decryption
  (`AttackRevealed` event) — the board stays hidden, the outcome does
  not. Only the SONAR count is revealed privately, to the scanner.
- Reward balances are confidential ERC-7984 tokens — your winnings are not
  public.

See [`docs/threat-model.md`](docs/threat-model.md) for what this does and
does not protect against.

## Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend — React + TS + Vite"]
        UI[Game UI]
        SDK[FHEVM SDK]
    end
    subgraph Chain["Sepolia"]
        Game[DeepSignalGame]
        Vault[DeepSignalRewards]
        cUSDT[cUSDTMock — ERC-7984]
    end
    subgraph Zama["Zama FHEVM"]
        COP[coprocessor]
        KMS[KMS]
        GW[Gateway]
    end
    UI --> SDK --> Game
    Game --> COP
    Vault -. reads xpOf .-> Game
    Vault --> cUSDT
    SDK --> GW --> KMS
```

- **Contracts** — [`docs/architecture.md`](docs/architecture.md),
  [`docs/contracts.md`](docs/contracts.md)
- **FHEVM integration** — [`docs/fhevm-integration.md`](docs/fhevm-integration.md),
  [`docs/foundry-fhevm.md`](docs/foundry-fhevm.md)
- **Encrypted input lifecycle** — [`docs/encrypted-input-lifecycle.md`](docs/encrypted-input-lifecycle.md)
- **ACL & decryption** — [`docs/acl-decryption.md`](docs/acl-decryption.md)

> **Contract interface note:** the game contracts have landed
> (`src/DeepSignalGame.sol`, `src/DeepSignalRewards.sol`,
> `script/Deploy.s.sol`). Function signatures, events, and constants in
> these docs are copied from the real `out/` ABI — see
> [`docs/contracts.md`](docs/contracts.md). Sepolia addresses are in
> [`docs/contract-addresses.md`](docs/contract-addresses.md) (v2, verified).

## Quickstart — local development

```bash
git clone https://github.com/fawazdevx/deep-signal.git
cd deep-signal
./scripts/setup.sh        # checks forge/node, installs deps
./scripts/check.sh        # forge build + forge test + forge fmt --check
```

### Commands

| Command | What it does |
|---|---|
| `forge build` | Compile contracts (solc 0.8.27, Cancun) |
| `forge test` | Run tests — **cleartext mock stack, not the real coprocessor/KMS** |
| `forge fmt` / `forge fmt --check` | Format / check formatting |
| `forge script script/Deploy.s.sol --rpc-url $SEPOLIA_RPC_URL --account deployer --broadcast --verify` | Deploy to Sepolia (Fawaz's PC only) |
| `./scripts/deploy.sh` | Deploy wrapper — same command, using the template shape: `--rpc-url $SEPOLIA_RPC_URL --chain-id 11155111 --account $DEPLOY_ACCOUNT --sender $OWNER_ADDRESS --broadcast --verify -vvv` |
| `anvil` | Local chain for manual testing |

Local dev details: [`docs/local-development.md`](docs/local-development.md).
Testing: [`docs/testing.md`](docs/testing.md).

## Deploying to Sepolia (Fawaz's PC)

Deployment is **not** done from this VM. Fawaz deploys himself after cloning
from GitHub. Full steps: [`docs/sepolia-deployment.md`](docs/sepolia-deployment.md).

```bash
# 1. One-time: import the deployer key into the Foundry keystore (never put a raw key in .env)
cast wallet import deployer --interactive

# 2. Configure
cp .env.example .env        # fill SEPOLIA_RPC_URL + OWNER_ADDRESS + ETHERSCAN_API_KEY

# 3. Deploy + verify — via the wrapper (recommended, uses your template shape)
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

# 4. Record the deployed addresses — the script writes
#    deployments/<chainId>.json (deployments/11155111.json on Sepolia);
#    mirror them into deployments/sepolia.json

# 5. Fund the reward vault with cUSDTMock (sponsor) — see docs/p2e-rewards.md
```

Verified cUSDTMock addresses (Sepolia, chain id 11155111, verified against
`zama-ai/protocol-registry` `testnet.md`):

| Token | Address |
|---|---|
| cUSDTMock (wrapper, ERC-7984) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` |

## Privacy model (summary)

- Ship placements: encrypted inputs, never plaintext on-chain.
- Attack resolution: homomorphic computation; hit/miss is revealed
  publicly (public decryption) — the board is private, the outcome is
  not.
- SONAR PULSE: encrypted row scan; the count is revealed only to the
  scanning player (user-decryption).
- Rewards: confidential ERC-7984 balances.
- What stays public: match existence, turn order, XP milestones, that a
  match ended and who won (the win itself is a public outcome; the board
  is not).

## Known limitations

- `forge test` runs against an **in-memory cleartext mock** of FHEVM, not
  the real coprocessor/KMS. Real Sepolia verification is Fawaz's job on
  his PC.
- Decryption on Sepolia is **asynchronous** (Gateway/KMS round-trip) — the
  UI must handle pending states.
- **Deployed to Sepolia and Etherscan-verified.**
  Game `0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4`,
  Rewards `0x24507972Eaa0e9e14d2e35F909B284588054aCB6`
  (see [`docs/contract-addresses.md`](docs/contract-addresses.md)).
- Full list: [`docs/known-limitations.md`](docs/known-limitations.md).

## Docs

| Doc | Covers |
|---|---|
| [`docs/overview.md`](docs/overview.md) | Project overview |
| [`docs/gameplay-rules.md`](docs/gameplay-rules.md) | Rules, XP, milestones |
| [`docs/why-confidentiality.md`](docs/why-confidentiality.md) | Why encryption is the game |
| [`docs/architecture.md`](docs/architecture.md) | System design |
| [`docs/contracts.md`](docs/contracts.md) | Contract inventory (ABI verified from `out/`) |
| [`docs/fhevm-integration.md`](docs/fhevm-integration.md) | FHEVM usage |
| [`docs/encrypted-input-lifecycle.md`](docs/encrypted-input-lifecycle.md) | Encrypt → submit → compute |
| [`docs/acl-decryption.md`](docs/acl-decryption.md) | ACL + user decryption |
| [`docs/randomness.md`](docs/randomness.md) | Randomness design |
| [`docs/sonar.md`](docs/sonar.md) | SONAR PULSE |
| [`docs/erc7984.md`](docs/erc7984.md) | Confidential token standard |
| [`docs/p2e-rewards.md`](docs/p2e-rewards.md) | XP, milestones, vault |
| [`docs/staked-tiers.md`](docs/staked-tiers.md) | Bronze staked tiers (flagged OFF until live-tested) |
| [`docs/threat-model.md`](docs/threat-model.md) | Threats & mitigations |
| [`docs/local-development.md`](docs/local-development.md) | Anvil + mock stack |
| [`docs/testing.md`](docs/testing.md) | Test strategy |
| [`docs/sepolia-deployment.md`](docs/sepolia-deployment.md) | Deploy runbook |
| [`docs/contract-addresses.md`](docs/contract-addresses.md) | Sepolia address manifest (v2, verified) |
| [`docs/frontend-deployment.md`](docs/frontend-deployment.md) | Vercel notes |
| [`docs/known-limitations.md`](docs/known-limitations.md) | Limitations |
| [`docs/future-development.md`](docs/future-development.md) | Roadmap |
| [`docs/foundry-fhevm.md`](docs/foundry-fhevm.md) | How the Foundry/FHEVM fit was resolved |
| [`docs/demo-script.md`](docs/demo-script.md) | 3-minute demo script |

## Demo

3-minute walkthrough script: [`docs/demo-script.md`](docs/demo-script.md)
(problem → deployment → battle → sonar → P2E → why Zama).

## License

MIT — see [`LICENSE`](LICENSE).
