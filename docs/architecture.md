# Architecture

## System overview

```mermaid
flowchart TB
    subgraph Client["Frontend — React + TypeScript + Vite + Tailwind"]
        UI[Game UI]
        SDK[FHEVM SDK — encrypt inputs, decrypt results]
        WALLET[Wallet — MetaMask / injected]
    end
    subgraph Sepolia["Ethereum Sepolia — chain id 11155111"]
        GAME[DeepSignalGame — match logic, encrypted boards]
        VAULT[DeepSignalRewards — holds cUSDTMock]
        CUSDT[cUSDTMock — ERC-7984 confidential token]
        USDT[USDTMock — underlying]
    end
    subgraph Zama["Zama FHEVM"]
        COP[coprocessor — homomorphic execution]
        KMS[KMS — key management]
        GW[Gateway — decryption requests]
        ACL[ACL — who may decrypt what]
    end
    UI --> SDK
    UI --> WALLET
    SDK --> GAME
    GAME --> COP
    GAME --> VAULT
    VAULT --> CUSDT
    CUSDT --> USDT
    SDK --> GW
    GW --> KMS
    GAME --> ACL
```

## Components

### Frontend (React + TS + Vite + Tailwind)

- Owns the game UI, wallet connection, and all FHEVM client-side work:
  encrypting ship placements and attacks, requesting decryption of
  results, and displaying them.
- Built by a separate builder; the contract side exposes only the ABI
  and the deployment addresses.
- Deployment notes: [frontend-deployment.md](frontend-deployment.md).

### Game contract (`DeepSignalGame`)

- Owns match lifecycle: creation, ship placement (encrypted), turns,
  attack resolution, SONAR PULSE, win/draw detection.
- Stores boards as encrypted values (`euint8` fleet coordinates,
  `ebool` validity/hit results).
- Emits XP events (`XpAwarded`); the reward vault reads XP from the
  game via `xpOf` — the game never calls the vault.
- Contract inventory: [contracts.md](contracts.md).

### Reward vault (`DeepSignalRewards`)

- Holds cUSDTMock funded by a sponsor.
- Releases confidential rewards when a player calls
  `claimMilestone` after reaching an XP milestone.
- Funding and claim flow: [p2e-rewards.md](p2e-rewards.md).

### cUSDTMock (ERC-7984)

- Confidential wrapper around USDTMock, already deployed on Sepolia:
  - Wrapper: `0x4E7B06D78965594eB5EF5414c357ca21E1554491`
  - Underlying USDTMock: `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`
- Verified against `zama-ai/protocol-registry` `testnet.md`.
- Standard details: [erc7984.md](erc7984.md).

### Zama FHEVM services

| Service | Role |
|---|---|
| Coprocessor | Executes homomorphic operations for the game contract |
| KMS | Holds decryption keys; never exposes them |
| Gateway | Relays user decryption requests to the KMS |
| ACL | On-chain registry of who is allowed to decrypt each ciphertext |

## Match lifecycle

```mermaid
stateDiagram-v2
    [*] --> Created: createMatch
    Created --> Joined: joinMatch
    Created --> Cancelled: cancelMatch (either player, before start)
    Joined --> Validating: deployFleet (each player)
    Validating --> Validating: finalizeFleetValidation (KMS callback)
    Validating --> StarterPending: both fleets validated, FHE.randEuint8(2)
    StarterPending --> Playing: finalizeStarter (KMS callback)
    Playing --> Playing: attack → revealAttack (hit/miss, public)
    Playing --> Playing: useSonar (row count, scanner only)
    Playing --> Won: 3 hits
    Playing --> Drawn: 12 attacks each, no winner
    Playing --> Won: forfeitMatch (opponent wins)
    Won --> [*]: XP awarded, claims unlocked
    Drawn --> [*]: XP awarded, claims unlocked
    Cancelled --> [*]
```

## Data flow — one attack

```mermaid
sequenceDiagram
    participant P as Player (browser)
    participant G as Game contract
    participant C as Coprocessor
    participant K as KMS/Gateway
    P->>G: attack(matchId, coord) — coord is a PUBLIC uint8, 0..24
    G->>C: homomorphic hit check vs encrypted board (FHE.eq per ship, OR)
    C-->>G: encrypted hit (ebool), made publicly decryptable
    G-->>P: AttackRequested(matchId, attacker, coord, handle)
    K->>G: revealAttack(matchId, clearHit, proof) — anyone may call it
    G->>G: record hit/miss, switch turn, check win/draw
    G-->>P: AttackRevealed(matchId, attacker, coord, hit) — hit is PUBLIC
```

Fleet validation, the starter draw, and attack reveals all use the
same async **public-decryption** pattern: the contract computes an
encrypted result, marks it publicly decryptable, and a KMS callback
(`finalizeFleetValidation` / `finalizeStarter` / `revealAttack`)
verifies signatures and applies the cleartext result. Only two things
use **user-decryption** (ACL-gated, scanner/owner only): a player's
own fleet handles and the SONAR count (`getSonarCount`). See
[acl-decryption.md](acl-decryption.md).

Full lifecycle: [encrypted-input-lifecycle.md](encrypted-input-lifecycle.md).
Decryption: [acl-decryption.md](acl-decryption.md).

## Trust assumptions

- Zama coprocessor/KMS/Gateway behave as documented (see
  [threat-model.md](threat-model.md)).
- The deployer configures the vault and token addresses correctly.
- Players keep their own wallets secure; decryption rights are tied to
  their addresses.

## Design constraints

- All game state that would leak the board must be encrypted at rest
  on-chain; plaintext coordinates must never appear in calldata, events,
  or storage.
- Decryption is asynchronous on Sepolia; the UI must handle pending
  results (see [known-limitations.md](known-limitations.md)).
- Gas: FHE operations are more expensive than plaintext ones; board size
  (5×5) and ship count (3) were chosen partly to keep per-turn costs
  reasonable. Exact gas figures are TBD from real Sepolia runs.
