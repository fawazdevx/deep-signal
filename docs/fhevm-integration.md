# FHEVM Integration

## Stack

- **Zama FHEVM 0.11.1** — `@fhevm-solidity` 0.11.1 (Soldeer),
  `forge-fhevm` rev `eba2324` (submodule).
- **Config:** `ZamaEthereumConfig`. `SepoliaConfig` was removed in this
  FHEVM version — do not re-add it.
- **Test harness:** `forge-fhevm` `FhevmTest` (see
  [foundry-fhevm.md](foundry-fhevm.md) for how this fit was resolved).
- **Encrypted types:** `@encrypted-types` 0.0.4 alongside the FHEVM
  `euint*` types.

## How the game uses FHEVM

| Game need | FHEVM mechanism |
|---|---|
| Hide ship positions | Player encrypts placement in the browser (`externalEuint8[3]`); contract stores `euint8` handles |
| Validate fleets blind | Homomorphic check (all coords < 25 AND distinct); result revealed by **public decryption** (`finalizeFleetValidation`) |
| Pick the starter | `FHE.randEuint8(2)`, revealed by **public decryption** (`finalizeStarter`) |
| Resolve attacks blind | Homomorphic `FHE.eq` per ship, OR-ed; result revealed by **public decryption** (`revealAttack` → `AttackRevealed`) |
| Hide SONAR results | Encrypted row count (`euint8`); ACL grant to the scanning player only + **user decryption** (`getSonarCount`) |
| Confidential rewards | ERC-7984 confidential token (cUSDTMock) |

## Encrypted data in the contract

Ship boards are stored as `euint8[3]` handles per player
(`_fleets`, read back opaque via `getFleet`). The contract never
holds a plaintext coordinate. Results the contract must act on —
fleet validity (`ebool`), starter (`euint8`), hit/miss (`ebool`) —
are revealed by **public decryption** (`FHE.makePubliclyDecryptable`
+ `FHE.checkSignatures` in the `finalize*` / `revealAttack`
callbacks). Only the SONAR count (`euint8`) stays behind
user-decryption, ACL-gated to the scanner.

## Two environments, two stacks

| Environment | FHE backend | Behaviour |
|---|---|---|
| `forge test` (local) | In-memory **cleartext mock** (`FhevmTest`) | Fast, synchronous, no coprocessor/KMS. Tests logic, not real FHE. |
| Sepolia (real) | Real coprocessor + KMS + Gateway | Asynchronous decryption, real gas costs, real latency. |

This is the single most important fact about the integration: **passing
`forge test` proves the game logic works; it does not prove the game
works on Sepolia.** Real Sepolia verification is Fawaz's job on his PC
(see [testing.md](testing.md) and [known-limitations.md](known-limitations.md)).

## Client-side SDK

The frontend uses the FHEVM SDK (via Zama's fhevm-react-template
patterns) to:

1. Encrypt inputs (ship placements, sponsor funding amounts) before
   sending. Attacks and SONAR rows are **public** `uint8` values and
   are not encrypted.
2. Request user decryption of results via the Gateway/KMS — only the
   SONAR count and a player's own fleet handles need this; hit/miss,
   fleet validity, and the starter are public-decryption results
   readable from events.
3. Display plaintext results only to the entitled player.

The SDK version and exact integration are owned by the frontend builder;
this repo's contract side must keep the ABI stable so the SDK calls keep
working.

## References

- Zama fhevm-react-template (Foundry + `forge-fhevm` `FhevmTest`) — the
  officially supported Foundry path.
- [encrypted-input-lifecycle.md](encrypted-input-lifecycle.md)
- [acl-decryption.md](acl-decryption.md)
- [foundry-fhevm.md](foundry-fhevm.md)
