# Randomness

> **Status: decided and implemented.** The contracts use FHE-based
> randomness for the one place randomness is needed — who moves first.
> Everything else is deterministic. Verified in
> `src/DeepSignalGame.sol` (`_maybeStartMatch` / `finalizeStarter`).

## What randomness is (and isn't) needed for

| Need | Randomness required? | Mechanism |
|---|---|---|
| Ship placement | **No** — the player chooses their own placement. | — |
| Who moves first | **Yes** — drawn once both fleets validate. | `FHE.randEuint8(2)`, publicly decrypted |
| Attack outcomes | **No** — hit/miss is deterministic given the board and the attack. | — |
| SONAR scan | **No** — the player chooses the row. | — |
| Reward claim amounts | **No** — fixed per claim (`rewardPerClaim`, default 1). | — |

DEEP SIGNAL needs on-chain randomness in exactly one place: the
starting player. That is a deliberate property: the game is a
deterministic game of hidden information, not a lottery.

## The chosen mechanism: FHE randomness for the starting player

Once both fleets are validated, `_maybeStartMatch` draws the starter
with `FHE.randEuint8(2)` (an encrypted value in `[0, 2)` — 2 is a
power of 2, which the bounded-random API requires), marks it publicly
decryptable with `FHE.makePubliclyDecryptable`, and emits
`StarterDrawRequested(matchId, handle)`. The KMS public-decryption
callback `finalizeStarter(matchId, clearStarter, proof)` verifies the
KMS signatures with `FHE.checkSignatures` and sets `starter` and
`turn` to the drawn index (0 or 1) and `started = true`, emitting
`MatchStarted(matchId, starter)`.

Properties:

1. **Unpredictable to both players** before the draw — the value is
   generated inside FHE and is encrypted until the KMS decrypts it.
2. **Not manipulable via `block.timestamp` / `block.prevrandao`** —
   neither is used anywhere in the contracts.
3. **Verifiable** — the callback verifies KMS signatures over
   `(handle, abi.encode(clearStarter))`; a `clearStarter > 1` reverts
   with `InvalidPlayerIndex`.
4. **Async** — like fleet validation and attack reveals, the starter
   is resolved by a public-decryption callback, so the match enters a
   `starterPending` state between validation and start. The frontend
   must handle that pending state.

## Why the alternatives were rejected

| Option | Verdict |
|---|---|
| Fixed first player (match creator first) | Rejected — less fair/varied; FHE randomness was available at no extra dependency cost. |
| `block.prevrandao` | Rejected — weak manipulation guarantees, and unnecessary once FHE randomness exists. |
| Commit–reveal between players | Rejected — adds rounds and UX friction for a single coin flip. |
| VRF oracle (e.g. Chainlink VRF) | Rejected — extra dependency, cost, latency; no Sepolia VRF integration exists in this repo. |
| FHE-based randomness (Zama) | **Chosen** — native to the stack, already required for the game; `FHE.randEuint8` is the API used. |
