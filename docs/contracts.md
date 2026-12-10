# Contracts

> **Status: landed.** The game contracts are in `src/` (commit
> `3e1416a`), compiled with `forge build`, and covered by 49 tests
> (`forge test`: 34 game + 12 rewards + 3 FHECounter smoke). All
> signatures below are copied from the real `out/` ABI — verify with:
>
> ```bash
> forge build
> jq '.abi' out/DeepSignalGame.sol/DeepSignalGame.json
> jq '.abi' out/DeepSignalRewards.sol/DeepSignalRewards.json
> ```
>
> **Not deployed to Sepolia yet.** No game-contract addresses exist;
> `deployments/sepolia.json` is still all `null` for the game and vault.

## Inventory

| Contract | File | Purpose | Status |
|---|---|---|---|
| `DeepSignalGame` | `src/DeepSignalGame.sol` | Match lifecycle, encrypted fleets, turns, attack resolution, SONAR, win/draw, XP, Elo, leaderboard view | Landed, 34 tests |
| `DeepSignalRewards` | `src/DeepSignalRewards.sol` | Sponsor-funded vault; milestone claims paid in cUSDTMock (ERC-7984) | Landed, 12 tests |
| `FHECounter` | `src/FHECounter.sol` | Smoke-test contract proving the Foundry + FHEVM setup works | Done — 3/3 tests pass |

The vault was called `RewardVault` in early docs; the real contract
name is **`DeepSignalRewards`**. The game contract never calls the
vault: the vault reads XP from the game via `IDeepSignalGame.xpOf`
and players claim directly from the vault.

## External contracts (already deployed on Sepolia)

| Contract | Address | Source |
|---|---|---|
| cUSDTMock (ERC-7984 wrapper) | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` | zama-ai/protocol-registry `testnet.md` |
| USDTMock (underlying) | `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0` | zama-ai/protocol-registry `testnet.md` |

## `DeepSignalGame` — external functions (ABI)

Constants (all `view`): `BOARD_CELLS() → 25`, `BOARD_DIM() → 5`,
`SHIPS_PER_PLAYER() → 3`, `MAX_ATTACKS_PER_PLAYER() → 12`,
`SONAR_CHARGES() → 2`, `START_RATING() → 1000`,
`MIN_RATING() → 100`, `ELO_K() → 32`,
`XP_COMPLETE_RANKED() → 5`, `XP_WIN_BONUS() → 20`,
`XP_LOSS_BONUS() → 5`, `XP_DRAW_BONUS() → 8`.
Anti-abuse config (owner-settable): `dailyQualifyingCap() → 10`,
`sameOpponentCooldown() → 1 days`.

```solidity
// Match lifecycle
function createMatch(bool ranked) external returns (uint256 matchId);
function joinMatch(uint256 matchId) external;
function cancelMatch(uint256 matchId) external;   // before start only, either player
function forfeitMatch(uint256 matchId) external;  // active match only; opponent wins

// Fleet deployment + async validation (public decryption)
function deployFleet(uint256 matchId, externalEuint8[3] coords, bytes[3] proofs) external;
function finalizeFleetValidation(uint256 matchId, address player, bool clearValid, bytes proof) external;
function finalizeStarter(uint256 matchId, uint8 clearStarter, bytes proof) external;

// Attacks (async hit/miss reveal, public decryption)
function attack(uint256 matchId, uint8 coord) external;  // coord is PUBLIC, 0..24
function revealAttack(uint256 matchId, bool clearHit, bytes proof) external;

// SONAR PULSE (row scan, count returned encrypted to the scanner only)
function useSonar(uint256 matchId, uint8 row) external;  // row 0..4

// Admin (season config only, owner)
function setDailyQualifyingCap(uint256 cap) external;
function setSameOpponentCooldown(uint256 cooldown) external;

// Views
function getMatch(uint256 matchId) external view returns (
    address player0, address player1, bool ranked, bool cancelled,
    bool started, bool finished, address winner, uint8 turn, uint8 starter,
    uint8[2] attacksUsed, uint8[2] hitsScored, uint8[2] sonarCharges);
function isAttackPending(uint256 matchId) external view returns (bool);
function pendingAttack(uint256 matchId) external view returns (address attacker, uint8 coord, bytes32 handle);
function getFleet(uint256 matchId, uint8 playerIdx) external view returns (euint8[3]); // opaque handles
function fleetDeployed(uint256, uint8) external view returns (bool);
function fleetValidated(uint256, uint8) external view returns (bool);
function fleetValidationPending(uint256, uint8) external view returns (bool);
function getFleetValidationHandle(uint256, uint8) external view returns (bytes32);
function getStarterHandle(uint256) external view returns (bytes32);
function getSonarCount(uint256 matchId, uint8 playerIdx) external view returns (euint8); // user-decrypt
function sonarUses(uint256, uint8) external view returns (uint8);
function getPlayerStats(address) external view returns (PlayerStats); // wins, losses, draws, games, rating, xp
function xpOf(address) external view returns (uint256);
function ratingOf(address) external view returns (uint32);           // 1000 if unrated
function rankedCompletionsToday(address) external view returns (uint256);
function getTopPlayers(uint256 limit) external view
    returns (address[] players, uint32[] ratings, uint256[] xps);    // limit capped at 100
function playerCount() external view returns (uint256);
```

### `DeepSignalGame` — events

`MatchCreated(matchId, creator, ranked)`,
`MatchJoined(matchId, joiner)`, `MatchCancelled(matchId, by)`,
`FleetDeployed(matchId, player)`,
`FleetValidationRequested(matchId, player, handle)`,
`FleetValidated(matchId, player, valid)`,
`FleetRejected(matchId, player)`,
`StarterDrawRequested(matchId, handle)`,
`MatchStarted(matchId, starter)`,
`AttackRequested(matchId, attacker, coord, handle)`,
`AttackRevealed(matchId, attacker, coord, hit)` — **hit/miss is public**,
`SonarUsed(matchId, player, row, chargesLeft)`,
`MatchFinished(matchId, winner, draw)`,
`MatchForfeited(matchId, forfeiter, winner)`,
`XpAwarded(player, matchId, amount)`,
`DailyCapUpdated(newCap)`, `SameOpponentCooldownUpdated(newCooldown)`.
No event ever contains a fleet coordinate.

Key custom errors: `MatchNotFound`, `NotAPlayer`, `NotYourTurn`,
`SelfMatch`, `MatchAlreadyJoined`, `MatchNotJoinable`,
`MatchAlreadyStarted`, `MatchNotStarted`, `MatchAlreadyFinished`,
`MatchAlreadyCancelled`, `FleetAlreadyDeployed`, `FleetNotDeployed`,
`FleetValidationPending`, `FleetAlreadyValidated`,
`NoFleetValidationPending`, `NoAttackPending`, `AttackPending`,
`NoStarterPending`, `InvalidCoord`, `InvalidRow`, `AlreadyAttacked`,
`NoSonarCharges`, `InvalidPlayerIndex`, `InvalidCap`, `ZeroAddress`.

## `DeepSignalRewards` — external functions (ABI)

Constants: `MILESTONE_COUNT() → 4`,
`MILESTONE_XP(i) → [100, 200, 300, 500]`,
`MILESTONE_CLAIMS(i) → [1, 2, 3, 5]` (claims granted per milestone;
cumulative entitlements 1 / 3 / 6 / 11).
Defaults: `rewardPerClaim() → 1` whole token per claim,
`seasonCap() → 0` (0 = uncapped), `seasonId() → 1` after deploy.
Claim statuses: `ClaimStatus` enum `None / Paid / Failed`.

```solidity
constructor(address game_, address token_);
function startSeason(uint256 newSeasonId, uint256 capBaseUnits) external; // owner
function setSeasonCap(uint256 capBaseUnits) external;                     // owner
function setRewardPerClaim(uint256 newRewardPerClaim) external;          // owner
function setGame(address game_) external;                                // owner
function setToken(address token_) external;                              // owner
function fundFromSponsor(externalEuint64 encryptedAmount, bytes inputProof)
    external returns (euint64 transferred);
function vaultBalance() external view returns (euint64); // opaque handle
function claimAmountBaseUnits() public view returns (uint256); // rewardPerClaim * 10**token.decimals()
function claimMilestone(uint256 milestone) external;      // 0..3; re-call retries a Failed claim
function claimStatus(address player, uint256 season, uint256 milestone)
    external view returns (ClaimStatus);
function claimableMilestones(address player) external view returns (bool[4]);
function totalEntitledClaims(address player) external view returns (uint256);
function paidClaims(address player) external view returns (uint256);
```

### `DeepSignalRewards` — events

`SeasonStarted(seasonId, capBaseUnits)`,
`SeasonCapUpdated(seasonId, newCap)`,
`RewardPerClaimUpdated(newRewardPerClaim)`,
`GameUpdated(game)`, `TokenUpdated(token)`,
`ClaimPaid(player, season, milestone, amountBaseUnits)`,
`ClaimFailed(player, season, milestone, amountBaseUnits)`,
`VaultFunded(sponsor, amount)` (amount is an opaque `euint64` handle).

Key custom errors: `ZeroAddress`, `MilestoneOutOfRange`,
`NotEligible(player, milestone, xp, required)`,
`AlreadyClaimed(player, season, milestone)`,
`SeasonCapExceeded(season, requested, remaining)`,
`AmountOverflow(amount)`.

## Leaderboard — no separate contract

There is no leaderboard contract. `DeepSignalGame.getTopPlayers(limit)`
is a view in the game contract: it sorts the registered players by
effective rating (descending, selection sort in memory, limit capped
at 100) and returns `(players, ratings, xps)`. That is sufficient
because the player registry (`_players`) already lives in the game
contract, the data is public, and a separate contract would only
duplicate that registry. It is a read-only view, so it costs no gas
off-chain; on-chain calls are bounded by the 100-player cap.

## Dependencies

| Dependency | Version / revision | How pinned |
|---|---|---|
| `@fhevm-solidity` | 0.11.1 | Soldeer (`foundry.toml` + `soldeer.lock`) |
| `forge-fhevm` | rev `eba2324` | Git submodule (`dependencies/forge-fhevm`) |
| `forge-std` | 1.14.0 | Soldeer |
| OpenZeppelin contracts | 5.1.0 | Soldeer |
| OpenZeppelin confidential-contracts | rev `6edd293` | Git submodule |
| `@encrypted-types` | 0.0.4 | Soldeer |
| solc | 0.8.27, Cancun | `foundry.toml` |
| Foundry | 1.10.1 | `foundryup` |

## Config notes

- Contracts use `ZamaEthereumConfig` (SepoliaConfig is removed in
  FHEVM 0.11.x).
- `foundry.toml`: `src = "src"`, `libs = ["dependencies"]`,
  `optimizer_runs = 800`, `cbor_metadata = false`,
  `bytecode_hash = "none"`.
- No upgrade proxy: `script/Deploy.s.sol` deploys both contracts
  directly. A redeploy means new addresses.

## Deploy script

`script/Deploy.s.sol` (`Deploy.run()`): on Sepolia (chain id
11155111) it uses the live cUSDTMock wrapper
(`0x4E7B06D78965594eB5EF5414c357ca21E1554491`) and USDTMock
(`0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`); on any other chain it
deploys mock `ERC20Mock` + `ERC7984ERC20WrapperMock`. It deploys
`DeepSignalGame`, then `DeepSignalRewards(game, token)`, starts season
1 uncapped (`startSeason(1, 0)`), and writes a flat JSON manifest to
`deployments/<chainId>.json` (so `deployments/11155111.json` on
Sepolia) with keys `game`, `rewards`, `token`, `underlying`,
`deployer`, `chainId`, `seasonId`. `deployments/sepolia.json` mirrors
that schema for Sepolia.

Deploy commands (Fawaz's PC only):

```bash
# Dry run:
forge script script/Deploy.s.sol --rpc-url sepolia
# Live:
forge script script/Deploy.s.sol --rpc-url sepolia --account <name> --broadcast
```

## What to record here once deployed

Deployed addresses (Sepolia), constructor args, and the deploy
transaction hashes. Then update
[contract-addresses.md](contract-addresses.md) and
`deployments/sepolia.json`.
