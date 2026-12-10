// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin-contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin-contracts/utils/ReentrancyGuard.sol";

/// @title DEEP SIGNAL — confidential 2-player naval Battleship on FHEVM
/// @notice 5x5 board (coords 0..24), 3 ships per player, 1 attack per turn,
///         SONAR PULSE (2 charges/player), win = find all 3 enemy ships,
///         draw = both players exhaust 12 attacks each.
/// @dev Fleet coordinates are NEVER stored, emitted, or returned in plaintext.
///      They live onchain only as euint8 handles. All FHE results that the
///      contract must act on (fleet validity, hit/miss, starting player) go
///      through the async public-decryption flow:
///        1. compute encrypted result, FHE.makePubliclyDecryptable(result)
///        2. offchain relayer/KMS publicly decrypts it
///        3. anyone calls the finalize* callback with (cleartext, proof);
///           the callback verifies FHE.checkSignatures before acting.
///      Nothing in this contract ever require()s on an encrypted bool.
contract DeepSignalGame is ZamaEthereumConfig, Ownable, ReentrancyGuard {
    // ------------------------------------------------------------------------
    // Constants
    // ------------------------------------------------------------------------
    uint8 public constant BOARD_CELLS = 25;
    uint8 public constant BOARD_DIM = 5;
    uint8 public constant SHIPS_PER_PLAYER = 3;
    uint8 public constant MAX_ATTACKS_PER_PLAYER = 12;
    uint8 public constant SONAR_CHARGES = 2;
    uint32 public constant START_RATING = 1000;
    uint32 public constant MIN_RATING = 100;
    uint32 public constant ELO_K = 32;

    // XP (ranked matches only; practice earns 0 redeemable XP).
    uint256 public constant XP_COMPLETE_RANKED = 5;
    uint256 public constant XP_WIN_BONUS = 20;
    uint256 public constant XP_LOSS_BONUS = 5;
    uint256 public constant XP_DRAW_BONUS = 8;

    // ------------------------------------------------------------------------
    // Types
    // ------------------------------------------------------------------------
    struct MatchInfo {
        address player0;
        address player1;
        bool ranked;
        bool cancelled;
        bool started;
        bool finished;
        address winner; // address(0) means draw (once finished)
        uint8 turn; // index (0/1) of the player whose turn it is
        uint8 starter; // index (0/1) of the randomly drawn starting player
        bool starterResolved;
        bool starterPending;
        bool attackPending;
        address pendingAttacker;
        uint8 pendingCoord;
        bytes32 pendingAttackHandle;
        uint8[2] attacksUsed;
        uint8[2] hitsScored;
        uint8[2] sonarCharges;
        uint32[2] attackedBitmap; // per-attacker bitmap of coords already attacked
    }

    struct PlayerStats {
        uint32 wins;
        uint32 losses;
        uint32 draws;
        uint32 games;
        uint32 rating; // 0 = unrated, effective rating is START_RATING
        uint256 xp;
    }

    // ------------------------------------------------------------------------
    // Errors
    // ------------------------------------------------------------------------
    error MatchNotFound(uint256 matchId);
    error NotAPlayer(uint256 matchId, address caller);
    error NotYourTurn(uint256 matchId, address caller);
    error SelfMatch();
    error MatchAlreadyJoined(uint256 matchId);
    error MatchNotJoinable(uint256 matchId);
    error MatchAlreadyStarted(uint256 matchId);
    error MatchNotStarted(uint256 matchId);
    error MatchAlreadyFinished(uint256 matchId);
    error MatchAlreadyCancelled(uint256 matchId);
    error FleetAlreadyDeployed(uint256 matchId);
    error FleetNotDeployed(uint256 matchId);
    error FleetValidationPending(uint256 matchId);
    error FleetAlreadyValidated(uint256 matchId);
    error NoFleetValidationPending(uint256 matchId);
    error NoAttackPending(uint256 matchId);
    error AttackPending(uint256 matchId);
    error NoStarterPending(uint256 matchId);
    error InvalidCoord(uint8 coord);
    error InvalidRow(uint8 row);
    error AlreadyAttacked(uint256 matchId, uint8 coord);
    error NoSonarCharges(uint256 matchId);
    error InvalidPlayerIndex(uint8 index);
    error InvalidCap(uint256 cap);
    error ZeroAddress();

    // ------------------------------------------------------------------------
    // Events (never contain fleet coordinates)
    // ------------------------------------------------------------------------
    event MatchCreated(uint256 indexed matchId, address indexed creator, bool ranked);
    event MatchJoined(uint256 indexed matchId, address indexed joiner);
    event MatchCancelled(uint256 indexed matchId, address indexed by);
    event FleetDeployed(uint256 indexed matchId, address indexed player);
    event FleetValidationRequested(uint256 indexed matchId, address indexed player, bytes32 handle);
    event FleetValidated(uint256 indexed matchId, address indexed player, bool valid);
    event FleetRejected(uint256 indexed matchId, address indexed player);
    event StarterDrawRequested(uint256 indexed matchId, bytes32 handle);
    event MatchStarted(uint256 indexed matchId, address indexed starter);
    event AttackRequested(uint256 indexed matchId, address indexed attacker, uint8 coord, bytes32 handle);
    event AttackRevealed(uint256 indexed matchId, address indexed attacker, uint8 coord, bool hit);
    event SonarUsed(uint256 indexed matchId, address indexed player, uint8 row, uint8 chargesLeft);
    event MatchFinished(uint256 indexed matchId, address indexed winner, bool draw);
    event MatchForfeited(uint256 indexed matchId, address indexed forfeiter, address indexed winner);
    event XpAwarded(address indexed player, uint256 indexed matchId, uint256 amount);
    event DailyCapUpdated(uint256 newCap);
    event SameOpponentCooldownUpdated(uint256 newCooldown);

    // ------------------------------------------------------------------------
    // Storage
    // ------------------------------------------------------------------------
    uint256 private _nextMatchId = 1;
    mapping(uint256 => MatchInfo) private _matches;

    // Encrypted fleets: matchId => player index (0/1) => 3 encrypted coords.
    mapping(uint256 => mapping(uint8 => euint8[3])) private _fleets;
    mapping(uint256 => mapping(uint8 => bool)) private _fleetDeployed;
    mapping(uint256 => mapping(uint8 => bool)) private _fleetValidated;
    mapping(uint256 => mapping(uint8 => bool)) private _fleetValidationPending;
    mapping(uint256 => mapping(uint8 => bytes32)) private _fleetValidHandle;

    // Latest SONAR count per (match, player index). Only the requesting player
    // is ACL-allowed to user-decrypt it (plus this contract, which the ACL
    // requires for user-decrypt verification — that grants no one else access).
    mapping(uint256 => mapping(uint8 => euint8)) private _sonarCount;
    mapping(uint256 => mapping(uint8 => uint8)) private _sonarUses;

    mapping(address => PlayerStats) private _stats;
    address[] private _players;
    mapping(address => bool) private _seenPlayer;

    // Anti-abuse config (owner-settable, season config only).
    uint256 public dailyQualifyingCap = 10;
    uint256 public sameOpponentCooldown = 1 days;
    mapping(address => mapping(uint256 => uint256)) private _rankedCompletionsToday; // player => day => count
    mapping(bytes32 => uint256) private _lastRankedPairAt; // ordered-pair hash => timestamp

    constructor() Ownable(msg.sender) {}

    // ------------------------------------------------------------------------
    // Match lifecycle
    // ------------------------------------------------------------------------
    /// @notice Create a match. The creator is player 0 and waits for an opponent.
    function createMatch(bool ranked) external nonReentrant returns (uint256 matchId) {
        matchId = _nextMatchId++;
        MatchInfo storage m = _matches[matchId];
        m.player0 = msg.sender;
        m.ranked = ranked;
        m.sonarCharges[0] = SONAR_CHARGES;
        m.sonarCharges[1] = SONAR_CHARGES;
        _registerPlayer(msg.sender);
        emit MatchCreated(matchId, msg.sender, ranked);
    }

    /// @notice Join an open match as player 1.
    function joinMatch(uint256 matchId) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (m.cancelled) revert MatchAlreadyCancelled(matchId);
        if (m.player1 != address(0)) revert MatchAlreadyJoined(matchId);
        if (m.started || m.finished) revert MatchNotJoinable(matchId);
        if (msg.sender == m.player0) revert SelfMatch();
        m.player1 = msg.sender;
        _registerPlayer(msg.sender);
        emit MatchJoined(matchId, msg.sender);
    }

    /// @notice Cancel a match that has not started yet. Either player may cancel.
    /// @dev No stats or XP are recorded for a cancelled match.
    function cancelMatch(uint256 matchId) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (msg.sender != m.player0 && msg.sender != m.player1) revert NotAPlayer(matchId, msg.sender);
        if (m.started) revert MatchAlreadyStarted(matchId);
        if (m.finished) revert MatchAlreadyFinished(matchId);
        if (m.cancelled) revert MatchAlreadyCancelled(matchId);
        m.cancelled = true;
        emit MatchCancelled(matchId, msg.sender);
    }

    /// @notice Forfeit an active match. The opponent wins; the forfeiter
    ///         records a loss and earns 0 XP (anti-farming), the winner earns
    ///         win XP if the match otherwise qualifies.
    function forfeitMatch(uint256 matchId) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (!m.started) revert MatchNotStarted(matchId);
        if (m.finished) revert MatchAlreadyFinished(matchId);
        uint8 idx = _playerIndex(matchId, m, msg.sender);
        uint8 opp = 1 - idx;
        address winner = _playerAt(m, opp);
        m.finished = true;
        m.winner = winner;
        m.attackPending = false;
        emit MatchForfeited(matchId, msg.sender, winner);
        emit MatchFinished(matchId, winner, false);
        _recordResult(matchId, winner, false, true);
    }

    // ------------------------------------------------------------------------
    // Fleet deployment + async onchain validation
    // ------------------------------------------------------------------------
    /// @notice Deploy an encrypted fleet of 3 coordinates (each 0..24).
    /// @dev Coordinates are encrypted client-side; only handles are stored.
    ///      May be re-deployed only after a failed validation (FleetRejected).
    function deployFleet(uint256 matchId, externalEuint8[3] calldata coords, bytes[3] calldata proofs)
        external
        nonReentrant
    {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (m.cancelled) revert MatchAlreadyCancelled(matchId);
        if (m.started) revert MatchAlreadyStarted(matchId);
        uint8 idx = _playerIndex(matchId, m, msg.sender);
        if (_fleetDeployed[matchId][idx]) revert FleetAlreadyDeployed(matchId);
        if (_fleetValidationPending[matchId][idx]) revert FleetValidationPending(matchId);

        for (uint8 i = 0; i < SHIPS_PER_PLAYER; i++) {
            euint8 pos = FHE.fromExternal(coords[i], proofs[i]);
            _fleets[matchId][idx][i] = pos;
            // Contract must be allowed (for later FHE ops + user-decrypt
            // verification) and only the owner may user-decrypt the fleet.
            FHE.allowThis(pos);
            FHE.allow(pos, msg.sender);
        }
        _fleetDeployed[matchId][idx] = true;
        emit FleetDeployed(matchId, msg.sender);

        // --- Encrypted validity: every pos < 25 AND all three distinct. ---
        // No require() on any encrypted value: the boolean stays encrypted
        // until the KMS public-decryption callback confirms it.
        ebool inRange = FHE.and(
            FHE.and(FHE.lt(_fleets[matchId][idx][0], BOARD_CELLS), FHE.lt(_fleets[matchId][idx][1], BOARD_CELLS)),
            FHE.lt(_fleets[matchId][idx][2], BOARD_CELLS)
        );
        ebool distinct = FHE.and(
            FHE.and(
                FHE.ne(_fleets[matchId][idx][0], _fleets[matchId][idx][1]),
                FHE.ne(_fleets[matchId][idx][0], _fleets[matchId][idx][2])
            ),
            FHE.ne(_fleets[matchId][idx][1], _fleets[matchId][idx][2])
        );
        ebool valid = FHE.and(inRange, distinct);
        FHE.makePubliclyDecryptable(valid);
        _fleetValidHandle[matchId][idx] = ebool.unwrap(valid);
        _fleetValidationPending[matchId][idx] = true;
        emit FleetValidationRequested(matchId, msg.sender, ebool.unwrap(valid));
    }

    /// @notice KMS public-decryption callback for fleet validation.
    /// @dev Verifies KMS signatures over (handle, abi.encode(clearValid)).
    ///      Only the valid/invalid boolean is revealed — never coordinates.
    ///      A rejected fleet may be re-deployed; a validated fleet is final.
    function finalizeFleetValidation(uint256 matchId, address player, bool clearValid, bytes calldata proof)
        external
        nonReentrant
    {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        uint8 idx = _playerIndexOf(matchId, m, player);
        if (!_fleetValidationPending[matchId][idx]) revert NoFleetValidationPending(matchId);
        bytes32 handle = _fleetValidHandle[matchId][idx];
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = handle;
        FHE.checkSignatures(handles, abi.encode(clearValid), proof);

        _fleetValidationPending[matchId][idx] = false;
        if (clearValid) {
            _fleetValidated[matchId][idx] = true;
            emit FleetValidated(matchId, player, true);
            _maybeStartMatch(matchId);
        } else {
            // Reject: clear deployment so the player can deploy a new fleet.
            _fleetDeployed[matchId][idx] = false;
            delete _fleets[matchId][idx];
            _fleetValidHandle[matchId][idx] = bytes32(0);
            emit FleetRejected(matchId, player);
            emit FleetValidated(matchId, player, false);
        }
    }

    /// @dev Once both fleets are validated, draw the starting player with
    ///      FHE randomness (never block.timestamp / blockhash / frontend RNG).
    function _maybeStartMatch(uint256 matchId) internal {
        MatchInfo storage m = _matches[matchId];
        if (m.started || m.starterPending || m.starterResolved) return;
        if (m.player1 == address(0)) return;
        if (!_fleetValidated[matchId][0] || !_fleetValidated[matchId][1]) return;
        // randEuint8(2) returns an encrypted value in [0, 2); 2 is a power of 2,
        // which the bounded-random API requires.
        euint8 starter = FHE.randEuint8(2);
        FHE.makePubliclyDecryptable(starter);
        m.starterPending = true;
        emit StarterDrawRequested(matchId, euint8.unwrap(starter));
        // Stash the handle on the match so the callback can verify it. We reuse
        // pendingAttackHandle's slot family via a dedicated mapping below.
        _starterHandle[matchId] = euint8.unwrap(starter);
    }

    mapping(uint256 => bytes32) private _starterHandle;

    /// @notice KMS public-decryption callback for the starting-player draw.
    function finalizeStarter(uint256 matchId, uint8 clearStarter, bytes calldata proof) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (!m.starterPending) revert NoStarterPending(matchId);
        if (clearStarter > 1) revert InvalidPlayerIndex(clearStarter);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = _starterHandle[matchId];
        FHE.checkSignatures(handles, abi.encode(clearStarter), proof);

        m.starterPending = false;
        m.starterResolved = true;
        m.starter = clearStarter;
        m.turn = clearStarter;
        m.started = true;
        emit MatchStarted(matchId, _playerAt(m, clearStarter));
    }

    // ------------------------------------------------------------------------
    // Attacks (async hit/miss reveal)
    // ------------------------------------------------------------------------
    /// @notice Attack a public coordinate (0..24) on your turn.
    /// @dev The hit result is encrypted and revealed only via the
    ///      revealAttack callback. While an attack is pending, the match
    ///      accepts no further attacks (attackPending flag).
    function attack(uint256 matchId, uint8 coord) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (m.cancelled) revert MatchAlreadyCancelled(matchId);
        if (!m.started) revert MatchNotStarted(matchId);
        if (m.finished) revert MatchAlreadyFinished(matchId);
        if (m.attackPending) revert AttackPending(matchId);
        uint8 idx = _playerIndex(matchId, m, msg.sender);
        if (m.turn != idx) revert NotYourTurn(matchId, msg.sender);
        if (coord >= BOARD_CELLS) revert InvalidCoord(coord);
        if ((m.attackedBitmap[idx] >> coord) & 1 == 1) revert AlreadyAttacked(matchId, coord);

        uint8 opp = 1 - idx;
        // Encrypted hit = OR over the opponent fleet of eq(coord, fleet[i]).
        ebool hit = FHE.or(
            FHE.or(FHE.eq(_fleets[matchId][opp][0], coord), FHE.eq(_fleets[matchId][opp][1], coord)),
            FHE.eq(_fleets[matchId][opp][2], coord)
        );
        FHE.makePubliclyDecryptable(hit);
        m.attackPending = true;
        m.pendingAttacker = msg.sender;
        m.pendingCoord = coord;
        m.pendingAttackHandle = ebool.unwrap(hit);
        emit AttackRequested(matchId, msg.sender, coord, ebool.unwrap(hit));
    }

    /// @notice KMS public-decryption callback for an attack.
    /// @dev Only this callback records HIT/MISS, updates hit counts, checks
    ///      the win (3 hits) and the draw (12 attacks each), and switches turn.
    function revealAttack(uint256 matchId, bool clearHit, bytes calldata proof) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (!m.attackPending) revert NoAttackPending(matchId);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = m.pendingAttackHandle;
        FHE.checkSignatures(handles, abi.encode(clearHit), proof);

        address attacker = m.pendingAttacker;
        uint8 coord = m.pendingCoord;
        uint8 idx = _playerIndexOf(matchId, m, attacker);
        uint8 opp = 1 - idx;

        m.attackPending = false;
        m.pendingAttackHandle = bytes32(0);
        m.attackedBitmap[idx] |= (uint32(1) << coord);
        m.attacksUsed[idx] += 1;
        if (clearHit) {
            m.hitsScored[idx] += 1;
        }
        emit AttackRevealed(matchId, attacker, coord, clearHit);

        if (m.hitsScored[idx] >= SHIPS_PER_PLAYER) {
            m.finished = true;
            m.winner = attacker;
            emit MatchFinished(matchId, attacker, false);
            _recordResult(matchId, attacker, false, false);
        } else if (m.attacksUsed[0] >= MAX_ATTACKS_PER_PLAYER && m.attacksUsed[1] >= MAX_ATTACKS_PER_PLAYER) {
            m.finished = true;
            m.winner = address(0);
            emit MatchFinished(matchId, address(0), true);
            _recordResult(matchId, address(0), true, false);
        } else {
            m.turn = opp;
        }
    }

    // ------------------------------------------------------------------------
    // SONAR PULSE
    // ------------------------------------------------------------------------
    /// @notice Scan one row (0..4) of the enemy board. Costs 1 of 2 charges.
    /// @dev Turn rule: SONAR may only be used on your own turn and does NOT
    ///      consume the turn. The count is computed encrypted (per-ship range
    ///      test: row*5 <= pos < row*5+5 — no FHE.div needed) and ACL-allowed
    ///      to the requester only (plus this contract, as the ACL requires for
    ///      user-decrypt verification). The opponent and the public cannot
    ///      decrypt it. Read it via getSonarCount + user-decrypt.
    function useSonar(uint256 matchId, uint8 row) external nonReentrant {
        MatchInfo storage m = _matches[matchId];
        if (m.player0 == address(0)) revert MatchNotFound(matchId);
        if (m.cancelled) revert MatchAlreadyCancelled(matchId);
        if (!m.started) revert MatchNotStarted(matchId);
        if (m.finished) revert MatchAlreadyFinished(matchId);
        if (m.attackPending) revert AttackPending(matchId);
        uint8 idx = _playerIndex(matchId, m, msg.sender);
        if (m.turn != idx) revert NotYourTurn(matchId, msg.sender);
        if (row >= BOARD_DIM) revert InvalidRow(row);
        if (m.sonarCharges[idx] == 0) revert NoSonarCharges(matchId);

        uint8 opp = 1 - idx;
        uint8 lo = row * BOARD_DIM;
        uint8 hi = lo + BOARD_DIM;
        euint8 count = FHE.asEuint8(0);
        for (uint8 i = 0; i < SHIPS_PER_PLAYER; i++) {
            ebool inRow = FHE.and(FHE.ge(_fleets[matchId][opp][i], lo), FHE.lt(_fleets[matchId][opp][i], hi));
            count = FHE.add(count, FHE.asEuint8(inRow));
        }
        FHE.allowThis(count);
        FHE.allow(count, msg.sender);
        _sonarCount[matchId][idx] = count;
        _sonarUses[matchId][idx] += 1;
        m.sonarCharges[idx] -= 1;
        emit SonarUsed(matchId, msg.sender, row, m.sonarCharges[idx]);
    }

    // ------------------------------------------------------------------------
    // Results, stats, XP, Elo
    // ------------------------------------------------------------------------
    /// @notice Elo-style rating. Simplified integer Elo, K=32:
    ///         expected score uses 10^((Rb-Ra)/400) with integer division on
    ///         the exponent (coarse but deterministic and fully onchain);
    ///         delta = K * (actual - expected); zero-sum; floor at MIN_RATING.
    ///         Practice matches do not move rating; ranked matches do.
    function _applyElo(address a, address b, address winner, bool draw) internal {
        uint32 ra = _effectiveRating(a);
        uint32 rb = _effectiveRating(b);
        uint256 expectedA = _expectedScoreBps(ra, rb);
        uint256 scoreA = draw ? 5000 : (winner == a ? 10000 : 0);
        int256 deltaA = (int256(uint256(ELO_K)) * (int256(scoreA) - int256(expectedA))) / 10000;
        _stats[a].rating = _clampRating(int256(uint256(ra)) + deltaA);
        _stats[b].rating = _clampRating(int256(uint256(rb)) - deltaA);
    }

    /// @dev Expected score of A against B in basis points (0..10000).
    function _expectedScoreBps(uint32 ra, uint32 rb) internal pure returns (uint256) {
        int256 diff = int256(uint256(rb)) - int256(uint256(ra)); // Rb - Ra
        uint256 exp = uint256(diff >= 0 ? diff : -diff) / 400;
        if (exp > 9) exp = 9;
        uint256 q = 10 ** exp;
        if (diff >= 0) {
            return 10000 / (1 + q);
        } else {
            return (10000 * q) / (1 + q);
        }
    }

    function _clampRating(int256 r) internal pure returns (uint32) {
        if (r < int256(uint256(MIN_RATING))) return MIN_RATING;
        if (r > int256(uint256(type(uint32).max))) return type(uint32).max;
        return uint32(uint256(r));
    }

    function _effectiveRating(address p) internal view returns (uint32) {
        uint32 r = _stats[p].rating;
        return r == 0 ? START_RATING : r;
    }

    /// @dev Records stats/XP for a finished match.
    ///      XP rules: ranked only. Completion = +5, win +20, loss +5, draw +8
    ///      (winner 25, loser 10, draw 13 each). Forfeit: winner earns win XP
    ///      if qualifying, forfeiter earns 0 XP.
    ///      XP is withheld (0) when the daily qualifying-match cap is hit or
    ///      the same pair played a ranked match inside sameOpponentCooldown —
    ///      the match still counts in stats, it just earns no XP.
    function _recordResult(uint256 matchId, address winner, bool draw, bool forfeit) internal {
        MatchInfo storage m = _matches[matchId];
        address a = m.player0;
        address b = m.player1;
        _stats[a].games += 1;
        _stats[b].games += 1;
        if (draw) {
            _stats[a].draws += 1;
            _stats[b].draws += 1;
        } else if (winner == a) {
            _stats[a].wins += 1;
            _stats[b].losses += 1;
        } else {
            _stats[b].wins += 1;
            _stats[a].losses += 1;
        }

        if (!m.ranked) return; // practice: stats only, no rating/XP movement

        _applyElo(a, b, winner, draw);

        uint256 day = block.timestamp / 1 days;
        bool capOk = _rankedCompletionsToday[a][day] < dailyQualifyingCap
            && _rankedCompletionsToday[b][day] < dailyQualifyingCap;
        bytes32 pairKey = _pairKey(a, b);
        bool coolOk =
            _lastRankedPairAt[pairKey] == 0 || block.timestamp >= _lastRankedPairAt[pairKey] + sameOpponentCooldown;
        bool qualifies = capOk && coolOk;
        if (qualifies) {
            _rankedCompletionsToday[a][day] += 1;
            _rankedCompletionsToday[b][day] += 1;
            _lastRankedPairAt[pairKey] = block.timestamp;
        }
        if (!qualifies) return;

        if (draw) {
            _awardXp(a, matchId, XP_COMPLETE_RANKED + XP_DRAW_BONUS);
            _awardXp(b, matchId, XP_COMPLETE_RANKED + XP_DRAW_BONUS);
        } else if (forfeit) {
            _awardXp(winner, matchId, XP_COMPLETE_RANKED + XP_WIN_BONUS);
            // forfeiter: 0 XP
        } else {
            address loser = winner == a ? b : a;
            _awardXp(winner, matchId, XP_COMPLETE_RANKED + XP_WIN_BONUS);
            _awardXp(loser, matchId, XP_COMPLETE_RANKED + XP_LOSS_BONUS);
        }
    }

    function _awardXp(address player, uint256 matchId, uint256 amount) internal {
        _stats[player].xp += amount;
        emit XpAwarded(player, matchId, amount);
    }

    function _pairKey(address a, address b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function _registerPlayer(address p) internal {
        if (!_seenPlayer[p]) {
            _seenPlayer[p] = true;
            _players.push(p);
        }
    }

    // ------------------------------------------------------------------------
    // Admin (season config only)
    // ------------------------------------------------------------------------
    function setDailyQualifyingCap(uint256 cap) external onlyOwner {
        if (cap == 0) revert InvalidCap(cap);
        dailyQualifyingCap = cap;
        emit DailyCapUpdated(cap);
    }

    function setSameOpponentCooldown(uint256 cooldown) external onlyOwner {
        sameOpponentCooldown = cooldown;
        emit SameOpponentCooldownUpdated(cooldown);
    }

    // ------------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------------
    function _playerIndex(uint256 matchId, MatchInfo storage m, address who) internal view returns (uint8) {
        if (who == m.player0) return 0;
        if (who == m.player1) return 1;
        revert NotAPlayer(matchId, who);
    }

    function _playerIndexOf(uint256 matchId, MatchInfo storage m, address who) internal view returns (uint8) {
        if (who == m.player0) return 0;
        if (who == m.player1) return 1;
        revert NotAPlayer(matchId, who);
    }

    function _playerAt(MatchInfo storage m, uint8 idx) internal view returns (address) {
        return idx == 0 ? m.player0 : m.player1;
    }

    function getMatch(uint256 matchId)
        external
        view
        returns (
            address player0,
            address player1,
            bool ranked,
            bool cancelled,
            bool started,
            bool finished,
            address winner,
            uint8 turn,
            uint8 starter,
            uint8[2] memory attacksUsed,
            uint8[2] memory hitsScored,
            uint8[2] memory sonarCharges
        )
    {
        MatchInfo storage m = _matches[matchId];
        return (
            m.player0,
            m.player1,
            m.ranked,
            m.cancelled,
            m.started,
            m.finished,
            m.winner,
            m.turn,
            m.starter,
            m.attacksUsed,
            m.hitsScored,
            m.sonarCharges
        );
    }

    function isAttackPending(uint256 matchId) external view returns (bool) {
        return _matches[matchId].attackPending;
    }

    function pendingAttack(uint256 matchId) external view returns (address attacker, uint8 coord, bytes32 handle) {
        MatchInfo storage m = _matches[matchId];
        return (m.pendingAttacker, m.pendingCoord, m.pendingAttackHandle);
    }

    /// @notice Encrypted fleet handles for a player. Opaque to everyone;
    ///         only the owning player is ACL-allowed to user-decrypt them.
    function getFleet(uint256 matchId, uint8 playerIdx) external view returns (euint8[3] memory) {
        if (playerIdx > 1) revert InvalidPlayerIndex(playerIdx);
        return _fleets[matchId][playerIdx];
    }

    function fleetDeployed(uint256 matchId, uint8 playerIdx) external view returns (bool) {
        return _fleetDeployed[matchId][playerIdx];
    }

    function fleetValidated(uint256 matchId, uint8 playerIdx) external view returns (bool) {
        return _fleetValidated[matchId][playerIdx];
    }

    function fleetValidationPending(uint256 matchId, uint8 playerIdx) external view returns (bool) {
        return _fleetValidationPending[matchId][playerIdx];
    }

    /// @notice Handle of the pending fleet-validity ebool (for the relayer).
    function getFleetValidationHandle(uint256 matchId, uint8 playerIdx) external view returns (bytes32) {
        return _fleetValidHandle[matchId][playerIdx];
    }

    /// @notice Handle of the pending starting-player draw (for the relayer).
    function getStarterHandle(uint256 matchId) external view returns (bytes32) {
        return _starterHandle[matchId];
    }

    /// @notice Latest encrypted SONAR count for a player. Only that player is
    ///         ACL-allowed to user-decrypt it.
    function getSonarCount(uint256 matchId, uint8 playerIdx) external view returns (euint8) {
        if (playerIdx > 1) revert InvalidPlayerIndex(playerIdx);
        return _sonarCount[matchId][playerIdx];
    }

    function sonarUses(uint256 matchId, uint8 playerIdx) external view returns (uint8) {
        return _sonarUses[matchId][playerIdx];
    }

    function getPlayerStats(address player) external view returns (PlayerStats memory) {
        PlayerStats memory s = _stats[player];
        if (s.rating == 0) s.rating = START_RATING;
        return s;
    }

    function xpOf(address player) external view returns (uint256) {
        return _stats[player].xp;
    }

    function ratingOf(address player) external view returns (uint32) {
        return _effectiveRating(player);
    }

    function rankedCompletionsToday(address player) external view returns (uint256) {
        return _rankedCompletionsToday[player][block.timestamp / 1 days];
    }

    /// @notice Top `limit` players by rating (descending). Simple selection
    ///         sort in memory; limit capped at 100. Implemented as a view in
    ///         the game contract — no separate leaderboard contract.
    function getTopPlayers(uint256 limit)
        external
        view
        returns (address[] memory players, uint32[] memory ratings, uint256[] memory xps)
    {
        uint256 n = _players.length;
        if (limit > 100) limit = 100;
        if (limit > n) limit = n;
        players = new address[](limit);
        ratings = new uint32[](limit);
        xps = new uint256[](limit);
        // Selection sort over a memory copy of the player list.
        address[] memory sorted = new address[](n);
        for (uint256 i = 0; i < n; i++) sorted[i] = _players[i];
        for (uint256 i = 0; i < limit; i++) {
            uint256 best = i;
            for (uint256 j = i + 1; j < n; j++) {
                if (_effectiveRating(sorted[j]) > _effectiveRating(sorted[best])) best = j;
            }
            (sorted[i], sorted[best]) = (sorted[best], sorted[i]);
            players[i] = sorted[i];
            ratings[i] = _effectiveRating(sorted[i]);
            xps[i] = _stats[sorted[i]].xp;
        }
    }

    function playerCount() external view returns (uint256) {
        return _players.length;
    }
}
