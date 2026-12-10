// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmTest} from "forge-fhevm/FhevmTest.sol";
import {Vm} from "forge-std/Vm.sol";
import {DeepSignalGame} from "../src/DeepSignalGame.sol";
import {IERC20} from "@openzeppelin-contracts/token/ERC20/IERC20.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {ERC7984ERC20WrapperMock} from "@openzeppelin/confidential-contracts/mocks/token/ERC7984ERC20WrapperMock.sol";
import {ERC20Mock} from "@openzeppelin/confidential-contracts/mocks/token/ERC20Mock.sol";
import {ebool, euint8, euint64, externalEuint64, externalEuint8} from "encrypted-types/EncryptedTypes.sol";

contract DeepSignalGameTest is FhevmTest {
    DeepSignalGame internal game;
    ERC7984ERC20WrapperMock internal token;
    ERC20Mock internal underlying;

    uint256 internal constant ALICE_PK = 0xA11CE;
    uint256 internal constant BOB_PK = 0xB0B;
    uint256 internal constant CAROL_PK = 0xCA901;
    uint256 internal constant PLATFORM_PK = 0x51A7;
    address internal alice;
    address internal bob;
    address internal carol;
    address internal platformAddr;

    // Bronze entry: 3 whole cUSDT = 3_000_000 base units at 6 decimals.
    uint256 internal constant ENTRY_BASE = 3_000_000;
    uint256 internal constant FUND = 10_000_000;

    // Alice fleet [0, 1, 2] (row 0), Bob fleet [20, 21, 22] (row 4).
    uint8[3] internal aliceFleet = [0, 1, 2];
    uint8[3] internal bobFleet = [20, 21, 22];

    function setUp() public override {
        super.setUp();
        disableHCUDepthLimit();
        underlying = new ERC20Mock("USDTMock", "USDT", 6);
        token = new ERC7984ERC20WrapperMock(IERC20(address(underlying)), "cUSDTMock", "cUSDT", "");
        game = new DeepSignalGame(address(token));
        platformAddr = vm.addr(PLATFORM_PK);
        game.setPlatformAddress(platformAddr);
        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);
    }

    // ------------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------------
    function _deployFleet(uint256 matchId, address player, uint8[3] memory coords) internal {
        externalEuint8[3] memory enc;
        bytes[3] memory proofs;
        for (uint8 i = 0; i < 3; i++) {
            (externalEuint8 e, bytes memory p) = encryptUint8(coords[i], player, address(game));
            enc[i] = e;
            proofs[i] = p;
        }
        vm.prank(player);
        game.deployFleet(matchId, enc, proofs);
    }

    function _finalizeValidation(uint256 matchId, address player, uint8 idx) internal returns (bool clearValid) {
        bytes32 handle = game.getFleetValidationHandle(matchId, idx);
        clearValid = decrypt(ebool.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(clearValid));
        game.finalizeFleetValidation(matchId, player, clearValid, proof);
    }

    /// @dev Create + join + deploy both fleets + validate both. Returns matchId.
    function _setupDeployedMatch(bool ranked) internal returns (uint256 matchId) {
        vm.prank(alice);
        matchId = game.createMatch(ranked);
        vm.prank(bob);
        game.joinMatch(matchId);
        _deployFleet(matchId, alice, aliceFleet);
        _deployFleet(matchId, bob, bobFleet);
        _finalizeValidation(matchId, alice, 0);
        _finalizeValidation(matchId, bob, 1);
    }

    /// @dev Finalize the starter draw. Returns the starter player index (0/1).
    function _finalizeStarter(uint256 matchId) internal returns (uint8 starter) {
        bytes32 handle = game.getStarterHandle(matchId);
        starter = decrypt(euint8.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(starter));
        game.finalizeStarter(matchId, starter, proof);
    }

    function _startMatch(bool ranked) internal returns (uint256 matchId, uint8 starter) {
        matchId = _setupDeployedMatch(ranked);
        starter = _finalizeStarter(matchId);
    }

    // ------------------------------------------------------------------------
    // Staked (Bronze) helpers
    // ------------------------------------------------------------------------
    /// @dev Give a player confidential cUSDT and approve the game as operator.
    function _fundPlayer(address player, uint256 amount) internal {
        dealConfidential(IERC7984ERC20Wrapper(address(token)), player, amount);
        vm.prank(player);
        token.setOperator(address(game), type(uint48).max);
    }

    /// @dev Fresh encrypted entry input: user = game contract (the caller of
    ///      the token), target = token contract — same binding as fundFromSponsor.
    function _entryInput() internal returns (externalEuint64 enc, bytes memory proof) {
        (enc, proof) = encryptUint64(uint64(ENTRY_BASE), address(game), address(token));
    }

    function _createStaked() internal returns (uint256 matchId) {
        (externalEuint64 enc, bytes memory proof) = _entryInput();
        vm.prank(alice);
        matchId = game.createStakedMatch(0, enc, proof);
    }

    function _joinStaked(uint256 matchId, address player) internal {
        (externalEuint64 enc, bytes memory proof) = _entryInput();
        vm.prank(player);
        game.joinStakedMatch(matchId, enc, proof);
    }

    function _balance(address user, uint256 pk) internal returns (uint256) {
        euint64 bal = token.confidentialBalanceOf(user);
        bytes memory sig = signUserDecrypt(pk, address(token));
        return userDecrypt(euint64.unwrap(bal), user, address(token), sig);
    }

    /// @dev Funded + joined + fleets deployed + validated staked match.
    function _setupStakedMatch() internal returns (uint256 matchId) {
        _fundPlayer(alice, FUND);
        _fundPlayer(bob, FUND);
        matchId = _createStaked();
        _joinStaked(matchId, bob);
        _deployFleet(matchId, alice, aliceFleet);
        _deployFleet(matchId, bob, bobFleet);
        _finalizeValidation(matchId, alice, 0);
        _finalizeValidation(matchId, bob, 1);
    }

    function _startStakedMatch() internal returns (uint256 matchId, uint8 starter) {
        matchId = _setupStakedMatch();
        starter = _finalizeStarter(matchId);
    }

    /// @dev Play a staked match to a win for the starter (defender misses).
    function _playStakedToWin() internal returns (uint256 matchId, address winner) {
        uint8 starter;
        (matchId, starter) = _startStakedMatch();
        winner = _finishWin(matchId, starter);
    }

    /// @dev From a started match, the starter lands 3 hits; the defender
    ///      misses between turns. Returns the winner (the starter).
    function _finishWin(uint256 matchId, uint8 starter) internal returns (address winner) {
        uint8[3] memory missCoords = [12, 13, 14];
        uint8 missIdx = 0;
        for (uint8 round = 0; round < 3; round++) {
            address attacker = _turnPlayer(matchId);
            uint8[3] memory enemyFleet = attacker == alice ? bobFleet : aliceFleet;
            bool hit = _attackAndReveal(matchId, attacker, enemyFleet[round]);
            assertTrue(hit);
            (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
            if (finished) {
                winner = w;
                break;
            }
            bool miss = _attackAndReveal(matchId, _turnPlayer(matchId), missCoords[missIdx++]);
            assertFalse(miss);
        }
        assertEq(winner, starter == 0 ? alice : bob);
    }

    function _turnPlayer(uint256 matchId) internal view returns (address) {
        (address p0, address p1,,,,,, uint8 turn,,,,) = game.getMatch(matchId);
        return turn == 0 ? p0 : p1;
    }

    function _other(address player) internal view returns (address) {
        return player == alice ? bob : alice;
    }

    /// @dev Attack + reveal. Returns the decrypted hit result.
    function _attackAndReveal(uint256 matchId, address attacker, uint8 coord) internal returns (bool hit) {
        vm.prank(attacker);
        game.attack(matchId, coord);
        (,, bytes32 handle) = game.pendingAttack(matchId);
        hit = decrypt(ebool.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(hit));
        game.revealAttack(matchId, hit, proof);
    }

    /// @dev External wrapper so vm.expectRevert can catch userDecrypt reverts.
    function extUserDecrypt(bytes32 handle, address user, bytes memory sig) external returns (uint256) {
        return userDecrypt(handle, user, address(game), sig);
    }

    // ------------------------------------------------------------------------
    // create / join
    // ------------------------------------------------------------------------
    function test_createAndJoin() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        (address p0, address p1, bool ranked, bool cancelled, bool started, bool finished,,,,,,) =
            game.getMatch(matchId);
        assertEq(p0, alice);
        assertEq(p1, address(0));
        assertTrue(ranked);
        assertFalse(cancelled);
        assertFalse(started);
        assertFalse(finished);

        vm.prank(bob);
        game.joinMatch(matchId);
        (, p1,,,,,,,,,,) = game.getMatch(matchId);
        assertEq(p1, bob);
    }

    function test_joinOwnMatchReverts() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.SelfMatch.selector));
        game.joinMatch(matchId);
    }

    function test_joinTwiceReverts() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.MatchAlreadyJoined.selector, matchId));
        game.joinMatch(matchId);
    }

    function test_invalidPlayerCannotAttack() public {
        (uint256 matchId,) = _startMatch(true);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NotAPlayer.selector, matchId, carol));
        game.attack(matchId, 0);
    }

    function test_cancelBeforeStart() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        vm.prank(alice);
        game.cancelMatch(matchId);
        (,,, bool cancelled,,,,,,,,) = game.getMatch(matchId);
        assertTrue(cancelled);
        // No further play after cancel.
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.MatchAlreadyCancelled.selector, matchId));
        game.deployFleet(matchId, _dummyFleet(), _dummyProofs());
    }

    function _dummyFleet() internal pure returns (externalEuint8[3] memory f) {
        return f;
    }

    function _dummyProofs() internal pure returns (bytes[3] memory p) {
        return p;
    }

    // ------------------------------------------------------------------------
    // Fleet deployment + validation
    // ------------------------------------------------------------------------
    function test_fleetDeployAndValidate() public {
        uint256 matchId = _setupDeployedMatch(true);
        assertTrue(game.fleetValidated(matchId, 0));
        assertTrue(game.fleetValidated(matchId, 1));
        assertFalse(game.fleetValidationPending(matchId, 0));
    }

    function test_duplicatePositionsRejected() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        uint8[3] memory dup = [5, 5, 6];
        _deployFleet(matchId, alice, dup);
        bool valid = _finalizeValidation(matchId, alice, 0);
        assertFalse(valid);
        assertFalse(game.fleetValidated(matchId, 0));
        assertFalse(game.fleetDeployed(matchId, 0));
        // Re-deploy with a valid fleet works after rejection.
        _deployFleet(matchId, alice, aliceFleet);
        valid = _finalizeValidation(matchId, alice, 0);
        assertTrue(valid);
    }

    function test_outOfRangePositionsRejected() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        uint8[3] memory oor = [0, 1, 25];
        _deployFleet(matchId, alice, oor);
        bool valid = _finalizeValidation(matchId, alice, 0);
        assertFalse(valid);
    }

    function test_fleetValidationBadProofReverts() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        _deployFleet(matchId, alice, aliceFleet);
        bytes32 handle = game.getFleetValidationHandle(matchId, 0);
        // Proof is signed for the TRUE value; submitting the opposite value
        // with that proof must fail signature verification. (A proof signed
        // for the lie itself would verify — only the real KMS holds that key
        // in production, and the mock KMS key stands in for it here.)
        bool trueValid = decrypt(ebool.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(trueValid));
        vm.expectRevert();
        game.finalizeFleetValidation(matchId, alice, !trueValid, proof);
    }

    function test_matchStartsWithRandomStarter() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        assertTrue(starter == 0 || starter == 1);
        (,,,, bool started,,, uint8 turn,,,,) = game.getMatch(matchId);
        assertTrue(started);
        assertEq(turn, starter);
    }

    function test_fleetChangeAfterStartRejected() public {
        (uint256 matchId,) = _startMatch(true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.MatchAlreadyStarted.selector, matchId));
        game.deployFleet(matchId, _dummyFleet(), _dummyProofs());
    }

    // ------------------------------------------------------------------------
    // Attacks
    // ------------------------------------------------------------------------
    function test_validAttackHit() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address attacker = starter == 0 ? alice : bob;
        uint8 targetCoord = attacker == alice ? bobFleet[0] : aliceFleet[0];
        bool hit = _attackAndReveal(matchId, attacker, targetCoord);
        assertTrue(hit);
        (,,,,,,,,,, uint8[2] memory hits,) = game.getMatch(matchId);
        assertEq(hits[starter], 1);
    }

    function test_validAttackMiss() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address attacker = starter == 0 ? alice : bob;
        // Coord 12 is in neither fleet.
        bool hit = _attackAndReveal(matchId, attacker, 12);
        assertFalse(hit);
    }

    function test_repeatedAttackRejected() public {
        (uint256 matchId,) = _startMatch(true);
        address attacker = _turnPlayer(matchId);
        _attackAndReveal(matchId, attacker, 12);
        // Turn has passed to the other player; have them attack, then the
        // first player attacks 12 again on their next turn.
        address other = _other(attacker);
        _attackAndReveal(matchId, other, 13);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.AlreadyAttacked.selector, matchId, 12));
        game.attack(matchId, 12);
    }

    function test_wrongTurnRejected() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address notTurn = starter == 0 ? bob : alice;
        vm.prank(notTurn);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NotYourTurn.selector, matchId, notTurn));
        game.attack(matchId, 12);
    }

    function test_outOfBoardRejected() public {
        (uint256 matchId,) = _startMatch(true);
        address attacker = _turnPlayer(matchId);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.InvalidCoord.selector, 25));
        game.attack(matchId, 25);
    }

    function test_attackRevealBadProofReverts() public {
        (uint256 matchId,) = _startMatch(true);
        address attacker = _turnPlayer(matchId);
        vm.prank(attacker);
        game.attack(matchId, 12);
        (,, bytes32 handle) = game.pendingAttack(matchId);
        bool trueHit = decrypt(ebool.wrap(handle));
        // Proof is signed for the TRUE result; submitting the opposite value
        // with that proof must fail signature verification.
        bytes memory proof = buildDecryptionProof(handle, abi.encode(trueHit));
        vm.expectRevert();
        game.revealAttack(matchId, !trueHit, proof);
        assertTrue(game.isAttackPending(matchId));
    }

    function test_attackWhilePendingRejected() public {
        (uint256 matchId,) = _startMatch(true);
        address attacker = _turnPlayer(matchId);
        vm.prank(attacker);
        game.attack(matchId, 12);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.AttackPending.selector, matchId));
        game.attack(matchId, 13);
    }

    // ------------------------------------------------------------------------
    // SONAR
    // ------------------------------------------------------------------------
    function test_sonarCountRequesterOnly() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address requester = starter == 0 ? alice : bob;
        uint8[3] memory enemyFleet = requester == alice ? bobFleet : aliceFleet;
        uint8 enemyRow = enemyFleet[0] / 5; // 4 for Bob's fleet, 0 for Alice's
        vm.prank(requester);
        game.useSonar(matchId, enemyRow);
        euint8 countHandle = game.getSonarCount(matchId, starter);
        uint256 pk = requester == alice ? ALICE_PK : BOB_PK;
        bytes memory sig = signUserDecrypt(pk, address(game));
        uint256 count = userDecrypt(euint8.unwrap(countHandle), requester, address(game), sig);
        assertEq(count, 3);

        // Row with no enemy ships reads 0.
        uint8 emptyRow = enemyRow == 0 ? 4 : 0;
        vm.prank(requester);
        game.useSonar(matchId, emptyRow);
        countHandle = game.getSonarCount(matchId, starter);
        sig = signUserDecrypt(pk, address(game));
        count = userDecrypt(euint8.unwrap(countHandle), requester, address(game), sig);
        assertEq(count, 0);
    }

    function test_sonarChargeExhaustion() public {
        (uint256 matchId,) = _startMatch(true);
        address requester = _turnPlayer(matchId);
        vm.prank(requester);
        game.useSonar(matchId, 0);
        vm.prank(requester);
        game.useSonar(matchId, 1);
        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NoSonarCharges.selector, matchId));
        game.useSonar(matchId, 2);
    }

    function test_sonarWrongTurnRejected() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address notTurn = starter == 0 ? bob : alice;
        vm.prank(notTurn);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NotYourTurn.selector, matchId, notTurn));
        game.useSonar(matchId, 0);
    }

    function test_sonarInvalidRowRejected() public {
        (uint256 matchId,) = _startMatch(true);
        address requester = _turnPlayer(matchId);
        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.InvalidRow.selector, 5));
        game.useSonar(matchId, 5);
    }

    // ------------------------------------------------------------------------
    // Full games
    // ------------------------------------------------------------------------
    function test_fullGameToWinTwoWallets() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address winner;
        // Attacker hits all 3 enemy ships; defender always misses (coord 12/13/14).
        uint8[3] memory missCoords = [12, 13, 14];
        uint8 missIdx = 0;
        for (uint8 round = 0; round < 3; round++) {
            address attacker = _turnPlayer(matchId);
            uint8[3] memory enemyFleet = attacker == alice ? bobFleet : aliceFleet;
            bool hit = _attackAndReveal(matchId, attacker, enemyFleet[round]);
            assertTrue(hit);
            (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
            if (finished) {
                winner = w;
                break;
            }
            address defender = _turnPlayer(matchId);
            bool miss = _attackAndReveal(matchId, defender, missCoords[missIdx++]);
            assertFalse(miss);
        }
        (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
        assertTrue(finished);
        assertEq(w, winner);
        assertTrue(winner == alice || winner == bob);
        // Starter wins: they land the 3rd hit first (defender only got 2 turns).
        assertEq(winner, starter == 0 ? alice : bob);

        // XP: ranked win = 5 + 20 = 25, loss = 5 + 5 = 10.
        assertEq(game.xpOf(winner), 25);
        assertEq(game.xpOf(_other(winner)), 10);

        // Stats + Elo moved.
        DeepSignalGame.PlayerStats memory ws = game.getPlayerStats(winner);
        DeepSignalGame.PlayerStats memory ls = game.getPlayerStats(_other(winner));
        assertEq(ws.wins, 1);
        assertEq(ws.games, 1);
        assertEq(ls.losses, 1);
        assertEq(ls.games, 1);
        assertGt(ws.rating, 1000);
        assertLt(ls.rating, 1000);
    }

    function test_fullGameToDraw() public {
        (uint256 matchId,) = _startMatch(true);
        // Both players miss 12 times each (coords 3..14 avoid both fleets).
        // i/2 makes each player walk coords 3..14 in order on their own turns.
        for (uint8 i = 0; i < 24; i++) {
            address attacker = _turnPlayer(matchId);
            bool hit = _attackAndReveal(matchId, attacker, uint8(3 + i / 2));
            assertFalse(hit);
            (,,,,, bool finished,,,,,,) = game.getMatch(matchId);
            if (i < 23) assertFalse(finished);
        }
        (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
        assertTrue(finished);
        assertEq(w, address(0)); // draw
        assertEq(game.xpOf(alice), 13); // 5 + 8
        assertEq(game.xpOf(bob), 13);
        assertEq(game.getPlayerStats(alice).draws, 1);
        assertEq(game.getPlayerStats(bob).draws, 1);
    }

    function test_practiceGameEarnsNoXp() public {
        (uint256 matchId,) = _startMatch(false); // practice
        address attacker = _turnPlayer(matchId);
        vm.prank(attacker);
        game.forfeitMatch(matchId);
        (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
        assertTrue(finished);
        assertEq(w, _other(attacker));
        assertEq(game.xpOf(alice), 0);
        assertEq(game.xpOf(bob), 0);
        // Stats still recorded, rating untouched.
        assertEq(game.getPlayerStats(_other(attacker)).wins, 1);
        assertEq(game.ratingOf(alice), 1000);
        assertEq(game.ratingOf(bob), 1000);
    }

    function test_rankedForfeit() public {
        (uint256 matchId,) = _startMatch(true);
        address forfeiter = _turnPlayer(matchId);
        address winner = _other(forfeiter);
        vm.prank(forfeiter);
        game.forfeitMatch(matchId);
        assertEq(game.xpOf(winner), 25);
        assertEq(game.xpOf(forfeiter), 0); // forfeiter earns 0 XP
        assertEq(game.getPlayerStats(forfeiter).losses, 1);
    }

    // ------------------------------------------------------------------------
    // Privacy (negative tests)
    // ------------------------------------------------------------------------
    function test_opponentCannotDecryptFleet() public {
        uint256 matchId = _setupDeployedMatch(true);
        euint8[3] memory aliceHandles = game.getFleet(matchId, 0);
        bytes32 handle = euint8.unwrap(aliceHandles[0]);
        bytes memory sig = signUserDecrypt(BOB_PK, address(game));
        vm.expectRevert(abi.encodeWithSignature("UserNotAuthorizedForDecrypt(bytes32,address)", handle, bob));
        this.extUserDecrypt(handle, bob, sig);
    }

    function test_thirdPartyCannotDecryptFleet() public {
        uint256 matchId = _setupDeployedMatch(true);
        euint8[3] memory bobHandles = game.getFleet(matchId, 1);
        bytes32 handle = euint8.unwrap(bobHandles[1]);
        bytes memory sig = signUserDecrypt(CAROL_PK, address(game));
        vm.expectRevert(abi.encodeWithSignature("UserNotAuthorizedForDecrypt(bytes32,address)", handle, carol));
        this.extUserDecrypt(handle, carol, sig);
    }

    function test_ownerCanDecryptOwnFleet() public {
        uint256 matchId = _setupDeployedMatch(true);
        euint8[3] memory aliceHandles = game.getFleet(matchId, 0);
        bytes memory sig = signUserDecrypt(ALICE_PK, address(game));
        uint256 v0 = userDecrypt(euint8.unwrap(aliceHandles[0]), alice, address(game), sig);
        assertEq(v0, 0);
        sig = signUserDecrypt(ALICE_PK, address(game));
        uint256 v2 = userDecrypt(euint8.unwrap(aliceHandles[2]), alice, address(game), sig);
        assertEq(v2, 2);
    }

    function test_opponentCannotDecryptSonarCount() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address requester = starter == 0 ? alice : bob;
        address opponent = _other(requester);
        uint256 oppPk = opponent == alice ? ALICE_PK : BOB_PK;
        vm.prank(requester);
        game.useSonar(matchId, 4);
        euint8 countHandle = game.getSonarCount(matchId, starter);
        bytes32 handle = euint8.unwrap(countHandle);
        bytes memory sig = signUserDecrypt(oppPk, address(game));
        vm.expectRevert(abi.encodeWithSignature("UserNotAuthorizedForDecrypt(bytes32,address)", handle, opponent));
        this.extUserDecrypt(handle, opponent, sig);
    }

    // ------------------------------------------------------------------------
    // Admin / leaderboard
    // ------------------------------------------------------------------------
    function test_unauthorizedAdminRejected() public {
        vm.prank(alice);
        vm.expectRevert();
        game.setDailyQualifyingCap(5);
        vm.prank(alice);
        vm.expectRevert();
        game.setSameOpponentCooldown(0);
    }

    function test_ownerCanSetCaps() public {
        game.setDailyQualifyingCap(3);
        assertEq(game.dailyQualifyingCap(), 3);
        game.setSameOpponentCooldown(2 days);
        assertEq(game.sameOpponentCooldown(), 2 days);
    }

    function test_leaderboard() public {
        (uint256 matchId,) = _startMatch(true);
        // Starter wins quickly to create a rating gap.
        uint8[3] memory missCoords = [12, 13, 14];
        for (uint8 round = 0; round < 3; round++) {
            address attacker = _turnPlayer(matchId);
            uint8[3] memory enemyFleet = attacker == alice ? bobFleet : aliceFleet;
            _attackAndReveal(matchId, attacker, enemyFleet[round]);
            (,,,,, bool finished,,,,,,) = game.getMatch(matchId);
            if (finished) break;
            _attackAndReveal(matchId, _turnPlayer(matchId), missCoords[round]);
        }
        (address[] memory players, uint32[] memory ratings, uint256[] memory xps) = game.getTopPlayers(10);
        assertEq(players.length, 2);
        assertGt(ratings[0], ratings[1]); // winner on top
        assertEq(xps[0], 25);
        assertEq(xps[1], 10);
    }

    function test_dailyCapWithholdsXp() public {
        game.setDailyQualifyingCap(1);
        // First ranked game: XP awarded.
        (uint256 m1,) = _startMatch(true);
        address f1 = _turnPlayer(m1);
        vm.prank(f1);
        game.forfeitMatch(m1);
        assertEq(game.xpOf(_other(f1)), 25);
        // Second ranked game same day, same pair: stats recorded, XP withheld.
        // Note: same-opponent cooldown (1 day) also withholds; either way XP is 0.
        (uint256 m2,) = _startMatch(true);
        address f2 = _turnPlayer(m2);
        address w2 = _other(f2);
        vm.prank(f2);
        game.forfeitMatch(m2);
        assertEq(game.xpOf(alice), 25); // unchanged: no XP from the second game
        assertEq(game.xpOf(bob), 0); // bob won game 2 but earned 0 XP (withheld)
        assertEq(game.getPlayerStats(w2).wins, 1);
        assertEq(game.getPlayerStats(alice).games, 2);
        assertEq(game.getPlayerStats(bob).games, 2);
    }

    // ------------------------------------------------------------------------
    // Security checks (added 2026-12-10, docs/security-checks.md)
    // ------------------------------------------------------------------------
    /// @dev SONAR must not consume the attacker's turn: same player must
    ///      still be able to attack afterwards, with attacksUsed unchanged.
    function test_sonarDoesNotConsumeTurn() public {
        (uint256 matchId,) = _startMatch(true);
        address attacker = _turnPlayer(matchId);
        (,,,,,,,,, uint8[2] memory attacksBefore,,) = game.getMatch(matchId);
        vm.prank(attacker);
        game.useSonar(matchId, 0);
        assertEq(_turnPlayer(matchId), attacker);
        (,,,,,,,,, uint8[2] memory attacksAfter,,) = game.getMatch(matchId);
        assertEq(attacksAfter[0], attacksBefore[0]);
        assertEq(attacksAfter[1], attacksBefore[1]);
        // The same player can still attack on this turn.
        uint8[3] memory enemyFleet = attacker == alice ? bobFleet : aliceFleet;
        bool hit = _attackAndReveal(matchId, attacker, enemyFleet[0]);
        assertTrue(hit);
    }

    /// @dev No 32-byte word anywhere in the recorded logs (or in revert data)
    ///      may equal the ABI encoding of a fleet coordinate. Attack coords
    ///      are public by design, so the fleets here use coords that no
    ///      attack in this test ever targets.
    function _assertNoCoordWord(bytes memory data, uint8[6] memory coords) internal pure {
        if (data.length < 32) return;
        for (uint256 o = 0; o + 32 <= data.length; o++) {
            bytes32 word;
            assembly {
                word := mload(add(add(data, 0x20), o))
            }
            for (uint8 i = 0; i < 6; i++) {
                assertTrue(word != bytes32(uint256(coords[i])), "plaintext fleet coordinate leaked");
            }
        }
    }

    function test_noPlaintextFleetCoordinateInEventsOrReverts() public {
        uint8[3] memory fleetA = [uint8(7), 13, 23];
        uint8[3] memory fleetB = [uint8(3), 9, 19];
        uint8[6] memory allCoords = [uint8(7), 13, 23, 3, 9, 19];
        vm.recordLogs();
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        _deployFleet(matchId, alice, fleetA);
        _deployFleet(matchId, bob, fleetB);
        _finalizeValidation(matchId, alice, 0);
        _finalizeValidation(matchId, bob, 1);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertGt(logs.length, 0);
        for (uint256 i = 0; i < logs.length; i++) {
            _assertNoCoordWord(logs[i].data, allCoords);
            for (uint256 t = 0; t < logs[i].topics.length; t++) {
                _assertNoCoordWord(abi.encode(logs[i].topics[t]), allCoords);
            }
        }

        // Revert data: repeat-attacking a coord must not leak fleet coords.
        _finalizeStarter(matchId);
        address attacker = _turnPlayer(matchId);
        _attackAndReveal(matchId, attacker, 12); // miss, coord 12 is public
        _attackAndReveal(matchId, _turnPlayer(matchId), 14); // other player misses
        vm.prank(attacker);
        try game.attack(matchId, 12) {
            fail("repeat attack should have reverted");
        } catch (bytes memory reason) {
            // Must be AlreadyAttacked, and must not contain a fleet coord.
            assertEq(bytes4(reason), DeepSignalGame.AlreadyAttacked.selector);
            _assertNoCoordWord(reason, allCoords);
        }
    }

    /// @dev A KMS proof built for match A's fleet-validation handle must not
    ///      finalise match B's validation (handles differ per match).
    function test_finalizeValidationProofCannotReplayAcrossMatches() public {
        vm.prank(alice);
        uint256 matchA = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchA);
        vm.prank(alice);
        uint256 matchB = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchB);
        _deployFleet(matchA, alice, aliceFleet);
        _deployFleet(matchB, alice, aliceFleet);
        bytes32 handleA = game.getFleetValidationHandle(matchA, 0);
        bool validA = decrypt(ebool.wrap(handleA));
        bytes memory proofA = buildDecryptionProof(handleA, abi.encode(validA));
        vm.expectRevert();
        game.finalizeFleetValidation(matchB, alice, validA, proofA);
        assertTrue(game.fleetValidationPending(matchB, 0));
    }

    /// @dev Finalising the same validation twice must revert: the pending
    ///      flag is cleared by the first successful finalise.
    function test_finalizeValidationProofCannotReplayTwice() public {
        vm.prank(alice);
        uint256 matchId = game.createMatch(true);
        vm.prank(bob);
        game.joinMatch(matchId);
        _deployFleet(matchId, alice, aliceFleet);
        bytes32 handle = game.getFleetValidationHandle(matchId, 0);
        bool valid = decrypt(ebool.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(valid));
        game.finalizeFleetValidation(matchId, alice, valid, proof);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NoFleetValidationPending.selector, matchId));
        game.finalizeFleetValidation(matchId, alice, valid, proof);
    }

    /// @dev Out-of-turn attacks revert; a repeat attack on an already
    ///      attacked coord reverts on the attacker's next turn.
    function test_outOfTurnAndRepeatAttacksRevert() public {
        (uint256 matchId, uint8 starter) = _startMatch(true);
        address notTurn = starter == 0 ? bob : alice;
        vm.prank(notTurn);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NotYourTurn.selector, matchId, notTurn));
        game.attack(matchId, 12);
        address attacker = _turnPlayer(matchId);
        _attackAndReveal(matchId, attacker, 12);
        _attackAndReveal(matchId, _turnPlayer(matchId), 13);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.AlreadyAttacked.selector, matchId, 12));
        game.attack(matchId, 12);
    }

    // ------------------------------------------------------------------------
    // Staked tiers — Bronze only (docs/staked-tiers.md)
    // ------------------------------------------------------------------------
    function test_stakedCreateJoinCollectsEntries() public {
        _fundPlayer(alice, FUND);
        _fundPlayer(bob, FUND);
        uint256 matchId = _createStaked();
        (bool staked, uint8 tier, uint256 entry,,) = game.getStakedSummary(matchId);
        assertTrue(staked);
        assertEq(tier, 0);
        assertEq(entry, ENTRY_BASE);
        assertTrue(game.stakedEntryPaid(matchId, 0));
        assertFalse(game.stakedEntryPaid(matchId, 1));
        assertEq(_balance(alice, ALICE_PK), FUND - ENTRY_BASE); // entry in escrow
        _joinStaked(matchId, bob);
        assertTrue(game.stakedEntryPaid(matchId, 1));
        assertEq(_balance(bob, BOB_PK), FUND - ENTRY_BASE);
        assertEq(game.bronzeEntryBaseUnits(), ENTRY_BASE);
    }

    function test_stakedWinPayout80_20() public {
        (uint256 matchId, address winner) = _playStakedToWin();
        address loser = _other(winner);
        uint256 winnerPk = winner == alice ? ALICE_PK : BOB_PK;
        uint256 loserPk = loser == alice ? ALICE_PK : BOB_PK;
        // Pot 6 cUSDT: winner 4.8 (80%), platform 1.2 (20%).
        assertEq(_balance(winner, winnerPk), FUND - ENTRY_BASE + 4_800_000);
        assertEq(_balance(loser, loserPk), FUND - ENTRY_BASE);
        assertEq(_balance(platformAddr, PLATFORM_PK), 1_200_000);
        (,,, bool settled, bool pending) = game.getStakedSummary(matchId);
        assertTrue(settled);
        assertFalse(pending);
    }

    function test_stakedDrawRefundsBoth() public {
        (uint256 matchId,) = _startStakedMatch();
        for (uint8 i = 0; i < 24; i++) {
            address attacker = _turnPlayer(matchId);
            bool hit = _attackAndReveal(matchId, attacker, uint8(3 + i / 2));
            assertFalse(hit);
        }
        (,,,,, bool finished, address w,,,,,) = game.getMatch(matchId);
        assertTrue(finished);
        assertEq(w, address(0)); // draw
        assertEq(_balance(alice, ALICE_PK), FUND); // full refund
        assertEq(_balance(bob, BOB_PK), FUND);
        (,,, bool settled, bool pending) = game.getStakedSummary(matchId);
        assertTrue(settled);
        assertFalse(pending);
    }

    function test_stakedForfeitPaysWinner80_20() public {
        (uint256 matchId,) = _startStakedMatch();
        address forfeiter = _turnPlayer(matchId);
        address winner = _other(forfeiter);
        vm.prank(forfeiter);
        game.forfeitMatch(matchId);
        uint256 winnerPk = winner == alice ? ALICE_PK : BOB_PK;
        assertEq(_balance(winner, winnerPk), FUND - ENTRY_BASE + 4_800_000);
        assertEq(_balance(platformAddr, PLATFORM_PK), 1_200_000);
        (,,, bool settled,) = game.getStakedSummary(matchId);
        assertTrue(settled);
    }

    function test_stakedCancelRefundsBoth() public {
        _fundPlayer(alice, FUND);
        _fundPlayer(bob, FUND);
        uint256 matchId = _createStaked();
        _joinStaked(matchId, bob);
        vm.prank(alice);
        game.cancelMatch(matchId);
        assertEq(_balance(alice, ALICE_PK), FUND);
        assertEq(_balance(bob, BOB_PK), FUND);
        (,,, bool settled, bool pending) = game.getStakedSummary(matchId);
        assertTrue(settled);
        assertFalse(pending);
    }

    function test_stakedCancelBeforeJoinRefundsCreator() public {
        _fundPlayer(alice, FUND);
        uint256 matchId = _createStaked();
        vm.prank(alice);
        game.cancelMatch(matchId);
        assertEq(_balance(alice, ALICE_PK), FUND);
    }

    /// @dev Rating >= 1200 cannot create or join Bronze. Alice wins ranked
    ///      forfeits until her rating crosses 1200 (coarse Elo: +16/win
    ///      while the gap is < 400), then both gates are checked.
    function _raiseAliceRating() internal {
        for (uint256 i = 0; i < 20 && game.ratingOf(alice) < 1200; i++) {
            (uint256 m,) = _startMatch(true);
            vm.prank(bob);
            game.forfeitMatch(m);
        }
        assertGe(game.ratingOf(alice), 1200);
    }

    function _stakedInput() internal returns (externalEuint64 enc, bytes memory proof) {
        (enc, proof) = _entryInput();
    }

    function test_stakedRatingGateCreate() public {
        _raiseAliceRating();
        _fundPlayer(alice, FUND);
        (externalEuint64 enc, bytes memory proof) = _stakedInput();
        // Capture the rating BEFORE prank: evaluating it inside the
        // expectRevert argument would consume the prank (it is a call).
        uint32 rating = game.ratingOf(alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.TierNotEligible.selector, alice, rating, 1200));
        game.createStakedMatch(0, enc, proof);
    }

    function test_stakedRatingGateJoin() public {
        _raiseAliceRating();
        _fundPlayer(alice, FUND);
        _fundPlayer(bob, FUND);
        // Bob (low rating) can create; high-rated Alice cannot join it.
        (externalEuint64 encB, bytes memory proofB) = _stakedInput();
        vm.prank(bob);
        uint256 matchId = game.createStakedMatch(0, encB, proofB);
        (externalEuint64 encA, bytes memory proofA) = _stakedInput();
        uint32 rating = game.ratingOf(alice); // before prank (see above)
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.TierNotEligible.selector, alice, rating, 1200));
        game.joinStakedMatch(matchId, encA, proofA);
    }

    function test_stakedInvalidTierRejected() public {
        _fundPlayer(alice, FUND);
        (externalEuint64 enc, bytes memory proof) = _entryInput();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.InvalidTier.selector, 1));
        game.createStakedMatch(1, enc, proof);
    }

    function test_stakedFreeJoinRejected() public {
        _fundPlayer(alice, FUND);
        uint256 matchId = _createStaked();
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.MatchAlreadyStaked.selector, matchId));
        game.joinMatch(matchId);
    }

    /// @dev A free match has no stake: no entry, no operator, no payout.
    function test_freeMatchHasNoStake() public {
        uint256 matchId = _setupDeployedMatch(true); // no funding, no operator
        (bool staked,, uint256 entry,,) = game.getStakedSummary(matchId);
        assertFalse(staked);
        assertEq(entry, 0);
    }

    /// @dev Payout failure is retryable, never burned: swap the token to an
    ///      empty wrapper before the winning reveal so both payouts revert
    ///      (game has no balance in the new token), then swap back and retry.
    function test_stakedPayoutFailureRetryable() public {
        ERC20Mock underlyingB = new ERC20Mock("USDTMock", "USDT", 6);
        ERC7984ERC20WrapperMock tokenB =
            new ERC7984ERC20WrapperMock(IERC20(address(underlyingB)), "cUSDTMock", "cUSDT", "");
        (uint256 matchId, uint8 starter) = _startStakedMatch();
        address winner = starter == 0 ? alice : bob;
        uint256 winnerPk = winner == alice ? ALICE_PK : BOB_PK;

        // Point the game at the empty token, then play to the win: the
        // settlement at match finish tries to pay from the empty token.
        game.setToken(address(tokenB));
        address w = _finishWin(matchId, starter);
        assertEq(w, winner);
        (,,, bool settled, bool pending) = game.getStakedSummary(matchId);
        assertFalse(settled);
        assertTrue(pending);
        assertEq(_balance(winner, winnerPk), FUND - ENTRY_BASE); // nothing paid yet

        // Swap the real token back and retry: both payouts land, once.
        game.setToken(address(token));
        game.claimStakedPayout(matchId);
        assertEq(_balance(winner, winnerPk), FUND - ENTRY_BASE + 4_800_000);
        assertEq(_balance(platformAddr, PLATFORM_PK), 1_200_000);
        (,,, bool settled2, bool pending2) = game.getStakedSummary(matchId);
        assertTrue(settled2);
        assertFalse(pending2);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalGame.NoStakedPayoutPending.selector, matchId));
        game.claimStakedPayout(matchId);
        // No double payout on the (reverted) second retry.
        assertEq(_balance(winner, winnerPk), FUND - ENTRY_BASE + 4_800_000);
    }
}
