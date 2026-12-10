# SONAR PULSE

> **Verified from `src/DeepSignalGame.sol` (ABI: `useSonar`,
> `getSonarCount`, `sonarUses`).** Earlier drafts of this doc described
> a 3×3 area scan — that was wrong. SONAR scans **one row** and returns
> a **count** of enemy ships in that row. This doc is corrected to the
> contract.

## What it is

SONAR PULSE is DEEP SIGNAL's special ability: a limited-use scan that
counts how many enemy ships sit in one row of the enemy board, without
spending an attack.

| Property | Detail |
|---|---|
| Charges | **2 per player, per match** (`SONAR_CHARGES = 2`) |
| Scan | **One row** (`row` 0..4); result is a **count 0..3** of enemy ships in that row |
| Cost | Does **not** consume the player's attack for the turn |
| Turn rule | Only on **your own turn**, and **not while an attack is pending** |
| Visibility | Count is encrypted; revealed to the **scanning player only** via user-decryption |
| Board leakage | The scanner learns only the count for that row — not which cells, not ship identities |

## How it works (from the contract)

```mermaid
sequenceDiagram
    participant P as Scanning player
    participant G as Game contract
    participant C as Coprocessor
    participant K as KMS/Gateway
    P->>G: useSonar(matchId, row) — row is a PUBLIC uint8, 0..4
    G->>G: check own turn, attack not pending, row < 5, charges > 0
    G->>C: homomorphic per-ship range test: row*5 <= pos < row*5+5, sum the hits
    C-->>G: encrypted count (euint8, 0..3)
    G->>G: ACL-grant count to scanner only (FHE.allowThis + FHE.allow(count, scanner)), decrement charge
    G-->>P: SonarUsed(matchId, player, row, chargesLeft) — row and chargesLeft are public
    P->>K: request user decryption of getSonarCount(matchId, playerIdx)
    K-->>P: plaintext count (scanner only)
```

Function (from the ABI):

```solidity
function useSonar(uint256 matchId, uint8 row) external;
function getSonarCount(uint256 matchId, uint8 playerIdx) external view returns (euint8);
function sonarUses(uint256 matchId, uint8 playerIdx) external view returns (uint8);
```

The count is computed encrypted as a sum over the 3 enemy ships of
`pos >= row*5 && pos < row*5+5` — a range test, so there is no division
and no edge-of-board problem: rows are exact (row 0 = cells 0–4, …,
row 4 = cells 20–24). There is no 3×3 window and therefore no
edge-clamping behaviour to define.

## Rules and limits

- A player with 0 charges remaining cannot SONAR; the call reverts
  with `NoSonarCharges(matchId)`.
- `row >= 5` reverts with `InvalidRow(row)`.
- SONAR on someone else's turn reverts with `NotYourTurn`.
- SONAR while an attack is pending reverts with `AttackPending`.
- SONAR before the match has started reverts with
  `MatchNotStarted`; after it finished, `MatchAlreadyFinished`.
- The scan result is ACL-gated to the scanner. The opponent learns
  only that a SONAR was used (the public `SonarUsed` event carries the
  row and the charges left), not the count.
- SONAR results are **not** stored per row: `getSonarCount` returns the
  latest count for that player; each use overwrites it.
- SONAR does not reveal ship identities, only how many ships are in
  the row.

## Privacy notes

- The *fact* that a SONAR was used, and which row was scanned, is
  public on-chain metadata (a transaction + the `SonarUsed` event).
  The *count* is private to the scanner.
- A player who SONARs the same row twice wastes a charge; the UI
  should warn about this (frontend builder's call).
- SONAR interacts with the draw rule: it does not count as one of the
  12 attacks, so it cannot by itself force or avoid a draw.

## Open items

- Gas cost on Sepolia — TBD from a real run.
