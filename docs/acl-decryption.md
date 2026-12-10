# ACL & Decryption

## The problem

FHEVM can compute on encrypted data, but at some point a human needs to
see a result: "was that a hit?" The result must be decryptable by the
right players and by nobody else.

## The mechanism: ACL + user decryption — and public decryption

FHEVM's **ACL (Access Control List)** is an on-chain registry that
records, for each ciphertext handle, which addresses are allowed to
decrypt it. Two different reveal patterns are used in this repo:

- **User decryption (ACL-gated, private):** the contract grants
  decryption permission to specific addresses; only they can ask the
  Gateway/KMS to decrypt. Used for a player's own fleet handles and
  the SONAR count.
- **Public decryption (KMS callback, public):** the contract marks a
  result publicly decryptable (`FHE.makePubliclyDecryptable`); the KMS
  decrypts it and anyone can call the `finalize*` / `revealAttack`
  callback with the cleartext + proof, which the contract verifies
  with `FHE.checkSignatures` before acting. Used for fleet validity,
  the starter draw, and hit/miss — all results the contract itself
  must act on.

```mermaid
sequenceDiagram
    participant C as Game contract
    participant A as ACL
    participant P as Player (browser)
    participant G as Gateway
    participant K as KMS
    C->>A: grant decrypt permission to player(s)
    P->>G: request decryption of result handle
    G->>K: verify player is ACL-allowed
    K-->>G: plaintext result
    G-->>P: plaintext result (player only)
```

1. **Grant.** After computing an encrypted result, the contract grants
   decryption permission (via the ACL) to the entitled addresses.
2. **Request.** The player's frontend asks the Gateway to decrypt the
   result handle, signing the request with the player's wallet.
3. **Check.** The Gateway/KMS checks the ACL: is this address allowed to
   decrypt this handle? If not, the request is refused.
4. **Reveal.** The plaintext is returned to that player only.

## Who can decrypt what

| Ciphertext | How it is revealed | Allowed decryptors |
|---|---|---|
| Own ship board (`euint8[3]`) | User decryption; contract grants `FHE.allowThis` + `FHE.allow(pos, owner)` at deploy time | The board's owner |
| Fleet validity (`ebool`) | **Public decryption** — `finalizeFleetValidation` callback; `FleetValidated` event carries the boolean | Everyone (it is public) |
| Starter draw (`euint8`) | **Public decryption** — `finalizeStarter` callback; `MatchStarted` event carries the starter | Everyone (it is public) |
| Attack hit/miss (`ebool`) | **Public decryption** — `revealAttack` callback; `AttackRevealed` event carries the boolean | Everyone (it is public) |
| SONAR scan count (`euint8`) | User decryption; contract grants `FHE.allowThis` + `FHE.allow(count, scanner)` | The scanning player only |
| cUSDTMock balance | User decryption (ERC-7984) | The balance owner |
| Opponent's board | User decryption | **Nobody** (except the opponent themselves) |

## Key properties

- **Decryption is user-initiated for private results.** The contract
  never decrypts a board; it only grants permission. There is no
  on-chain plaintext of a fleet or a SONAR count. Public-decryption
  results (validity, starter, hit/miss) are revealed by the KMS and
  verified on-chain by signature, not by the contract decrypting
  anything itself.
- **Decryption is asynchronous on Sepolia.** The Gateway/KMS round-trip
  takes time; the UI must show a pending state and then the result. It is
  not instant like a local `forge test` mock.
- **Permissions are per-handle.** Granting access to one result does not
  grant access to the board or to other matches.
- **Grant lifetimes:** the contract grants with `FHE.allow` /
  `FHE.allowThis` (persistent grants, no expiry set in the contract)
  and `FHE.allowTransient` (this transaction only, used for the
  reward payout amount handed to the token). The game contract has no
  revocation path for fleet/SONAR grants; a grant lasts as long as the
  FHEVM ACL keeps it. Live KMS/Gateway grant behaviour on Sepolia is
  still TBD from a real run.

## Local vs Sepolia

| Aspect | `forge test` (mock) | Sepolia (real) |
|---|---|---|
| ACL | Mocked; grants are effectively immediate | Real on-chain ACL |
| Decryption | Synchronous, in-memory | Async Gateway/KMS round-trip |
| Failure mode | Test assertion | Pending/timeout in the UI |

## Open items

- Match-end results (win/loss) are public outcomes derived from the
  publicly decrypted hit counts — no decryption needed (see
  [gameplay-rules.md](gameplay-rules.md)).
- Frontend SDK version and decryption UX (frontend builder owns this).
- Live KMS/Gateway behaviour on Sepolia (latency, grant lifetimes) —
  TBD from a real run.
