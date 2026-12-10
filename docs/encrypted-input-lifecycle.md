# Encrypted Input Lifecycle

How a plaintext value becomes an on-chain encrypted input and gets
used by the contract — without the chain ever seeing the plaintext.

**Scope: only two inputs are encrypted.** Ship coordinates (fleet
deployment) and sponsor funding amounts. Attacks take a **public**
`uint8` coordinate and SONAR takes a **public** `uint8` row — neither
is an encrypted input, because the coordinate/row is not secret; the
*board* is.

## Flow

```mermaid
sequenceDiagram
    participant U as User (browser)
    participant S as FHEVM SDK
    participant C as Game contract
    participant P as Coprocessor
    U->>S: plaintext value (e.g. ship coordinate)
    S->>S: encrypt with FHEVM public key
    S-->>U: ciphertext + proof
    U->>C: submit encrypted input
    C->>C: verify input proof, store ciphertext
    C->>P: homomorphic operation (e.g. is this fleet valid?)
    P-->>C: encrypted result
    C->>C: public-decrypt result via KMS callback, or ACL-gate it (see acl-decryption.md)
```

## Steps

1. **Encrypt (client).** The frontend encrypts the value with the FHEVM
   SDK before it ever leaves the browser. The plaintext coordinate never
   appears in calldata, in a transaction, or in any log the user controls.
   Fleet deployment: `deployFleet(matchId, externalEuint8[3] coords,
   bytes[3] proofs)`. Sponsor funding: `fundFromSponsor(externalEuint64
   encryptedAmount, bytes inputProof)` — encrypted with user = vault
   address, target = token address (see
   [p2e-rewards.md](p2e-rewards.md)).
2. **Submit.** The ciphertext (plus its validity proof) is sent as a
   transaction argument to the game contract.
3. **Verify (contract).** The contract verifies the encrypted input via
   `FHE.fromExternal` (which binds the proof to the caller). Invalid
   inputs revert.
4. **Store.** The ciphertext is stored as contract state (the encrypted
   board).
5. **Compute (homomorphic).** The contract asks the coprocessor to run
   operations on the ciphertexts — e.g. "are all three fleet coords in
   range and distinct?" or "does this public attack cell equal any ship
   cell?" — and receives an encrypted boolean back.
6. **Reveal.** Results the contract must act on (fleet validity,
   starter, hit/miss) are revealed by **public decryption** via a KMS
   callback (`finalizeFleetValidation` / `finalizeStarter` /
   `revealAttack`); results only a player may see (SONAR count) are
   ACL-gated to that player for **user decryption** (see
   [acl-decryption.md](acl-decryption.md)).

## What must never happen

- Plaintext coordinates in calldata, events, revert strings, or logs.
  (Attack coordinates and SONAR rows are public by design — they are
  not fleet coordinates.)
- The contract decrypting a board in order to "check" it — decryption
  happens only via the ACL-gated user-decryption flow, and fleet
  validity is checked homomorphically with only the boolean revealed
  by public decryption.
- Reusing an encrypted input across matches: each `deployFleet` call
  creates fresh handles via `FHE.fromExternal` with a proof bound to
  the caller, and the handles are stored per `(matchId, player)`, so
  a fleet handle from one match is never read as another match's
  fleet. The same plaintext coordinate encrypted twice produces
  different ciphertexts (FHE encryption is randomised), so reusing a
  placement across matches leaks no on-chain correlation beyond what
  the player chose to repeat.

## Local vs Sepolia

| Step | `forge test` (mock) | Sepolia (real) |
|---|---|---|
| Encrypt | Mock encryption (cleartext under the hood) | Real FHE encryption via SDK |
| Verify | Mock verification | Real input proof verification |
| Compute | In-memory, synchronous | Coprocessor, asynchronous |
| Result | Available immediately | Available after Gateway/KMS round-trip |

## Verification commands

The encrypted-input flows are exercised by the game tests in `test/`
(34 game tests + 12 rewards tests; 49 total with the FHECounter
smoke test):

```bash
forge test -vvv
```

plus a manual Sepolia walkthrough on Fawaz's PC (see
[sepolia-deployment.md](sepolia-deployment.md)). Note the mock-stack
caveat: `forge test` uses cleartext-under-the-hood mock encryption,
so tests prove logic, not real FHE behaviour.
