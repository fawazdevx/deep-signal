# Gameplay Rules

> Verified from `src/DeepSignalGame.sol` and the `out/` ABI. Where an
> earlier draft guessed, this doc now states the contract behaviour.

## Setup

- **Players:** 2 per match.
- **Board:** 5×5 grid (25 cells, coords 0..24) per player.
- **Ships:** 3 per player. Each ship is a single cell — there are no
  ship sizes, shapes, or adjacency rules. Placement is a set of 3
  coordinates, each 0..24, all distinct.
- **Modes:** Practice and Ranked.

## Match lifecycle

| State | How it is reached |
|---|---|
| Created | `createMatch(ranked)` — creator is player 0, waits for an opponent. Match ids start at 1. |
| Joined | `joinMatch(matchId)` — a second player joins as player 1. Cannot join your own match (`SelfMatch`). |
| Cancelled | `cancelMatch(matchId)` — either player, **before the match starts**. No stats or XP are recorded. |
| Fleets deployed | Each player calls `deployFleet(matchId, externalEuint8[3] coords, bytes[3] proofs)` with client-encrypted coordinates. |
| Fleet validation pending | On deploy, the contract computes (encrypted) `all coords < 25 AND all distinct`, marks it publicly decryptable, and emits `FleetValidationRequested`. The KMS callback `finalizeFleetValidation(matchId, player, clearValid, proof)` verifies signatures and either validates the fleet (`FleetValidated`) or rejects it (`FleetRejected` + `FleetValidated(..., false)`). A rejected fleet may be re-deployed; a validated fleet is final. |
| Starter pending | Once both fleets validate, the contract draws the starter with `FHE.randEuint8(2)` and emits `StarterDrawRequested`. The KMS callback `finalizeStarter(matchId, clearStarter, proof)` sets the starter and the first turn and emits `MatchStarted`. See [randomness.md](randomness.md). |
| Playing | Players alternate attacks. |
| Finished — win | A player scores 3 hits. |
| Finished — draw | Both players have used 12 attacks each with no winner. |
| Finished — forfeit | `forfeitMatch(matchId)` — the forfeiter loses, the opponent wins. See below. |

There is **no timeout / stall rule**: a match only ends by win, draw,
forfeit, or pre-start cancellation. A player who stops playing stalls
the match until they forfeit or play. See
[known-limitations.md](known-limitations.md).

## Fleet placement rules (enforced on-chain, encrypted)

- Each coordinate must be `< 25` (in range) and all three must be
  distinct. The check is homomorphic; only the valid/invalid boolean
  is ever revealed, never the coordinates.
- A fleet may be re-deployed only after a failed validation
  (`FleetRejected`). Deploying twice without a rejection reverts with
  `FleetAlreadyDeployed`; deploying while validation is pending
  reverts with `FleetValidationPending`.

## Turn structure

1. Players alternate turns; the starter (random draw) takes the first
   turn.
2. On your turn you make **exactly 1 attack** against one enemy cell:
   `attack(matchId, coord)` where `coord` is a **public** `uint8`
   0..24. Attacking an already-attacked cell reverts with
   `AlreadyAttacked`; attacking off your turn reverts with
   `NotYourTurn`.
3. The attack result is computed homomorphically and revealed via the
   **public-decryption** callback `revealAttack(matchId, clearHit,
   proof)`, which emits `AttackRevealed(matchId, attacker, coord,
   hit)`. **Hit/miss is public** — anyone can read it from the event.
   While an attack is pending (`isAttackPending`), no further attack
   (or SONAR) is accepted (`AttackPending`).
4. On your turn you may instead spend a SONAR PULSE charge (see
   below). SONAR does not consume the turn.

## SONAR PULSE

- Each player has **2 charges** per match.
- A SONAR PULSE scans **one row** (0..4) and returns the **count of
  enemy ships in that row** (0..3), revealed to the scanning player
  only via user-decryption of `getSonarCount`. It is **not** a 3×3
  area scan — earlier drafts said 3×3; the contract scans a row.
- Using SONAR does **not** count as your attack for the turn.
- SONAR may only be used on your own turn and not while an attack is
  pending. Full details: [sonar.md](sonar.md).

## Winning, drawing, forfeiting

| Outcome | Condition |
|---|---|
| Win | You find (hit) all 3 enemy ships. |
| Draw | After **12 attacks each**, neither player has found all 3 ships. |
| Loss | Your opponent finds all 3 of your ships first. |
| Forfeit | You call `forfeitMatch`: your opponent wins. You record a loss and earn **0 XP** (anti-farming); the winner earns win XP if the match otherwise qualifies (see XP). |

## Modes

| Mode | Cost | Rewards |
|---|---|---|
| Practice | Free (no stake, no entry cost) | None — no XP, no rating change, no cUSDT |
| Ranked | Free (no stake, no entry cost) | SIGNAL XP + confidential cUSDTMock claims at milestones; Elo rating moves |

## SIGNAL XP (Ranked only)

| Event | XP |
|---|---|
| Complete a ranked match | +5 |
| Win | +20 |
| Loss | +5 |
| Draw | +8 |

So a win earns 25 XP total (5 completion + 20 win), a loss earns 10 XP
(5 + 5), and a draw earns 13 XP each (5 + 8). Practice matches earn
0 XP. A forfeiter earns 0 XP; the forfeit winner earns 25 XP if the
match qualifies.

### When XP is withheld (anti-farming)

XP is awarded only if the match **qualifies** — both players are
under the daily qualifying cap **and** the pair has not played a
ranked match inside the cooldown:

- **Daily qualifying cap:** `dailyQualifyingCap = 10` ranked
  completions per player per UTC day (owner-settable via
  `setDailyQualifyingCap`; `0` is rejected).
- **Same-opponent cooldown:** `sameOpponentCooldown = 1 day`
  (owner-settable via `setSameOpponentCooldown`). The pair key is an
  order-independent hash of the two addresses.

If a match does not qualify, it still counts in stats (games/wins/
losses/draws) and Elo still moves — it just earns **0 XP** for both
players. Check `rankedCompletionsToday(player)` to see the current
day's count.

## Elo rating (Ranked only)

- Start: **1000** for every player (unrated players read as 1000 via
  `ratingOf` / `getPlayerStats`).
- K-factor: **32**. Simplified integer Elo: expected score uses
  `10^((Rb-Ra)/400)` with integer division on the exponent (capped at
  9), delta = `K * (actual - expected)` in basis points, zero-sum
  between the two players.
- Floor: **100** — a rating never drops below 100.
- Practice matches do not move rating; ranked matches do (including
  forfeits and non-qualifying matches).

## Leaderboard

`getTopPlayers(limit)` (view, limit capped at 100) returns the top
players by rating descending, with ratings and XP. There is no
separate leaderboard contract — see [contracts.md](contracts.md).

## Milestones and reward claims

| Cumulative XP | Claims granted by this milestone | Cumulative claims entitled |
|---|---|---|
| 100 | 1 | 1 |
| 200 | 2 | 3 |
| 300 | 3 | 6 |
| 500 | 5 | 11 |

Each milestone is one claimable entry per season
(`claimMilestone(0..3)` in `DeepSignalRewards`); each claim pays
`rewardPerClaim` whole cUSDTMock tokens (default 1, converted with
the token's live `decimals()`). Claims, vault funding, and the exact
claim flow are documented in [p2e-rewards.md](p2e-rewards.md).

## What is public vs. private during a match

| Item | Visibility |
|---|---|
| Match exists, players, turn order | Public |
| Ship positions | Encrypted — only the owner can user-decrypt their own fleet handles |
| Attack target cell | **Public** (`attack` takes a plaintext `uint8`; `AttackRequested` carries the coord) |
| Hit / miss result | **Public** — revealed by public decryption; `AttackRevealed` carries the boolean |
| SONAR scan row | Public (`SonarUsed` carries the row and charges left) |
| SONAR scan count | Revealed to the scanning player only (user-decryption) |
| Match outcome (win / loss / draw) | Public |
| XP earned | Public (XP is a progression score, not game state) |
| Elo rating | Public |
| cUSDT reward balances | Confidential (ERC-7984) |

## Open questions (resolved from the contracts)

- Ship sizes / shapes: resolved — each ship is a single cell; the
  only placement rules are in-range (< 25) and distinct.
- Ranked entry cost / stake: resolved — none; matches are free to
  create and join.
- Exact claim amounts per milestone: resolved — flat
  `rewardPerClaim` (default 1 whole cUSDTMock) per claim; see
  [p2e-rewards.md](p2e-rewards.md).
- Timeout / forfeit rules: partially resolved — manual forfeit exists
  (`forfeitMatch`); there is **no timeout** for stalled matches. A
  timeout rule remains future work.
