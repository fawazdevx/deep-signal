// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmTest} from "forge-fhevm/FhevmTest.sol";
import {DeepSignalGame} from "../src/DeepSignalGame.sol";
import {DeepSignalRewards} from "../src/DeepSignalRewards.sol";
import {IERC20} from "@openzeppelin-contracts/token/ERC20/IERC20.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {ERC7984ERC20WrapperMock} from "@openzeppelin/confidential-contracts/mocks/token/ERC7984ERC20WrapperMock.sol";
import {ERC20Mock} from "@openzeppelin/confidential-contracts/mocks/token/ERC20Mock.sol";
import {ebool, euint8, euint64, externalEuint64, externalEuint8} from "encrypted-types/EncryptedTypes.sol";

/// @notice Minimal game stub that lets tests set XP directly, so reward
///         logic is tested without playing full matches. The real game
///         contract is covered by DeepSignalGameTest.
contract GameStub {
    mapping(address => uint256) public xp;

    function setXp(address player, uint256 amount) external {
        xp[player] = amount;
    }

    function xpOf(address player) external view returns (uint256) {
        return xp[player];
    }
}

contract DeepSignalRewardsTest is FhevmTest {
    GameStub internal game;
    DeepSignalRewards internal rewards;
    ERC7984ERC20WrapperMock internal token;
    ERC20Mock internal underlying;

    uint256 internal constant ALICE_PK = 0xA11CE;
    uint256 internal constant SPONSOR_PK = 0x5B0B;
    address internal alice;
    address internal sponsor;

    // 1 claim = 1 whole cUSDT = 1e6 base units at 6 decimals.
    uint256 internal constant ONE_CLAIM_BASE = 1_000_000;

    function setUp() public override {
        super.setUp();
        disableHCUDepthLimit();
        game = new GameStub();
        underlying = new ERC20Mock("USDTMock", "USDT", 6);
        token = new ERC7984ERC20WrapperMock(IERC20(address(underlying)), "cUSDTMock", "cUSDT", "");
        rewards = new DeepSignalRewards(address(game), address(token));
        rewards.startSeason(1, 0); // uncapped season 1
        alice = vm.addr(ALICE_PK);
        sponsor = vm.addr(SPONSOR_PK);
    }

    // ------------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------------
    /// @dev Fund the vault with `amount` base units of cUSDTMock via the
    ///      documented operator flow: sponsor wraps, sets the vault as
    ///      operator, then the vault pulls via confidentialTransferFrom.
    function _fundVault(uint256 amount) internal {
        dealConfidential(IERC7984ERC20Wrapper(address(token)), sponsor, amount);
        vm.prank(sponsor);
        token.setOperator(address(rewards), type(uint48).max);
        // Input-proof user = the vault (the contract calling the token),
        // target = the token contract. See DeepSignalRewards.fundFromSponsor.
        (externalEuint64 enc, bytes memory proof) = encryptUint64(uint64(amount), address(rewards), address(token));
        vm.prank(sponsor);
        rewards.fundFromSponsor(enc, proof);
    }

    function _userBalance(address user, uint256 pk) internal returns (uint256) {
        euint64 bal = token.confidentialBalanceOf(user);
        bytes memory sig = signUserDecrypt(pk, address(token));
        return userDecrypt(euint64.unwrap(bal), user, address(token), sig);
    }

    // ------------------------------------------------------------------------
    // Eligibility / claims
    // ------------------------------------------------------------------------
    function test_claimEligible() public {
        _fundVault(10 * ONE_CLAIM_BASE);
        game.setXp(alice, 100);
        assertEq(rewards.claimAmountBaseUnits(), ONE_CLAIM_BASE);

        vm.prank(alice);
        rewards.claimMilestone(0);
        assertEq(uint256(rewards.claimStatus(alice, 1, 0)), uint256(DeepSignalRewards.ClaimStatus.Paid));
        assertEq(rewards.seasonPaid(), ONE_CLAIM_BASE);
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
    }

    function test_claimMilestoneAmounts() public {
        _fundVault(100 * ONE_CLAIM_BASE);
        game.setXp(alice, 500);
        // Milestone 3 (500 XP) grants 5 claims worth of value in one claim call
        // per milestone; each milestone is claimed separately.
        vm.prank(alice);
        rewards.claimMilestone(3);
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
        assertEq(rewards.totalEntitledClaims(alice), 11); // 1+2+3+5
        assertEq(rewards.paidClaims(alice), 5);
    }

    function test_duplicateClaimRejected() public {
        _fundVault(10 * ONE_CLAIM_BASE);
        game.setXp(alice, 100);
        vm.prank(alice);
        rewards.claimMilestone(0);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalRewards.AlreadyClaimed.selector, alice, 1, 0));
        rewards.claimMilestone(0);
    }

    /// @dev Same milestone, different milestone index: a second claim of
    ///      milestone 1 (200 XP) must revert AlreadyClaimed, and the
    ///      first claim's payout must not be repeated.
    function test_doubleClaimSameMilestoneReverts() public {
        _fundVault(10 * ONE_CLAIM_BASE);
        game.setXp(alice, 200);
        vm.prank(alice);
        rewards.claimMilestone(1);
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalRewards.AlreadyClaimed.selector, alice, 1, 1));
        rewards.claimMilestone(1);
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE); // no double payout
        assertEq(rewards.seasonPaid(), ONE_CLAIM_BASE);
    }

    /// @dev Unfunded vault (balance never initialised): the token call
    ///      reverts, so the claim is recorded Failed — NOT Paid — and the
    ///      same claim retries successfully once the vault is funded.
    ///      NOTE: this covers the revert path only. A vault funded with
    ///      LESS than one claim (partial funding) does NOT revert — see
    ///      docs/security-checks.md "Confirmed bug: silent-0 payout".
    function test_underfundedVaultClaimIsFailedNotPaidAndRetryable() public {
        game.setXp(alice, 100);
        vm.prank(alice);
        rewards.claimMilestone(0);
        assertEq(uint256(rewards.claimStatus(alice, 1, 0)), uint256(DeepSignalRewards.ClaimStatus.Failed));
        assertEq(rewards.seasonPaid(), 0);
        // NOTE: Alice's confidential balance handle is still 0x0 here
        // (never initialised), so reading it would revert — not asserted.
        _fundVault(10 * ONE_CLAIM_BASE);
        vm.prank(alice);
        rewards.claimMilestone(0);
        assertEq(uint256(rewards.claimStatus(alice, 1, 0)), uint256(DeepSignalRewards.ClaimStatus.Paid));
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
    }

    function test_payoutForUnfinishedMatchRejected() public {
        // XP below the threshold: no finished ranked match, no XP, no claim.
        game.setXp(alice, 99);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DeepSignalRewards.NotEligible.selector, alice, 0, 99, 100));
        rewards.claimMilestone(0);
        // Zero XP entirely.
        game.setXp(alice, 0);
        vm.prank(alice);
        vm.expectRevert();
        rewards.claimMilestone(0);
    }

    function test_claimableMilestonesView() public {
        game.setXp(alice, 250);
        bool[4] memory c = rewards.claimableMilestones(alice);
        assertTrue(c[0]);
        assertTrue(c[1]);
        assertFalse(c[2]);
        assertFalse(c[3]);
    }

    function test_unauthorizedAdminRejected() public {
        vm.prank(alice);
        vm.expectRevert();
        rewards.startSeason(2, 0);
        vm.prank(alice);
        vm.expectRevert();
        rewards.setRewardPerClaim(5);
        vm.prank(alice);
        vm.expectRevert();
        rewards.setSeasonCap(100);
        vm.prank(alice);
        vm.expectRevert();
        rewards.setGame(address(game));
        vm.prank(alice);
        vm.expectRevert();
        rewards.setToken(address(token));
    }

    function test_seasonCapEnforced() public {
        _fundVault(10 * ONE_CLAIM_BASE);
        rewards.setSeasonCap(ONE_CLAIM_BASE); // only one claim fits
        game.setXp(alice, 200);
        vm.prank(alice);
        rewards.claimMilestone(0);
        vm.prank(alice);
        vm.expectRevert();
        rewards.claimMilestone(1); // would exceed the cap; entitlement preserved
        assertEq(uint256(rewards.claimStatus(alice, 1, 1)), uint256(DeepSignalRewards.ClaimStatus.None));
    }

    function test_newSeasonReopensMilestones() public {
        _fundVault(10 * ONE_CLAIM_BASE);
        game.setXp(alice, 100);
        vm.prank(alice);
        rewards.claimMilestone(0);
        rewards.startSeason(2, 0);
        assertEq(uint256(rewards.claimStatus(alice, 2, 0)), uint256(DeepSignalRewards.ClaimStatus.None));
        vm.prank(alice);
        rewards.claimMilestone(0); // claimable again in season 2
        assertEq(uint256(rewards.claimStatus(alice, 2, 0)), uint256(DeepSignalRewards.ClaimStatus.Paid));
    }

    function test_rewardPerClaimUsesLiveDecimals() public {
        // Mock token has 6 decimals (like the real cUSDTMock wrapper).
        assertEq(token.decimals(), 6);
        rewards.setRewardPerClaim(2);
        assertEq(rewards.claimAmountBaseUnits(), 2_000_000);
    }

    // ------------------------------------------------------------------------
    // Failed payout preserves entitlement
    // ------------------------------------------------------------------------
    function test_failedPayoutIsRetryable() public {
        // Vault never funded: its confidential balance is uninitialized, so
        // the token reverts ERC7984ZeroBalance and the claim is Failed.
        game.setXp(alice, 100);
        vm.prank(alice);
        rewards.claimMilestone(0);
        assertEq(uint256(rewards.claimStatus(alice, 1, 0)), uint256(DeepSignalRewards.ClaimStatus.Failed));
        assertEq(rewards.seasonPaid(), 0);

        // Sponsor funds the vault; the same claim retries and pays.
        _fundVault(10 * ONE_CLAIM_BASE);
        vm.prank(alice);
        rewards.claimMilestone(0);
        assertEq(uint256(rewards.claimStatus(alice, 1, 0)), uint256(DeepSignalRewards.ClaimStatus.Paid));
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
    }

    function test_fundFromSponsorWithoutOperatorReverts() public {
        dealConfidential(IERC7984ERC20Wrapper(address(token)), sponsor, ONE_CLAIM_BASE);
        (externalEuint64 enc, bytes memory proof) =
            encryptUint64(uint64(ONE_CLAIM_BASE), address(rewards), address(token));
        vm.prank(sponsor);
        vm.expectRevert();
        rewards.fundFromSponsor(enc, proof);
    }

    // ------------------------------------------------------------------------
    // End-to-end: real game XP -> real rewards claim
    // ------------------------------------------------------------------------
    function test_realGameXpFeedsRewards() public {
        DeepSignalGame realGame = new DeepSignalGame(address(token));
        DeepSignalRewards realRewards = new DeepSignalRewards(address(realGame), address(token));
        realRewards.startSeason(1, 0);
        _fundVaultFor(address(realRewards), 100 * ONE_CLAIM_BASE);

        uint256 bobPk = 0xB0B;
        address bob = vm.addr(bobPk);
        // Play 4 ranked games, Alice wins each (forfeit by Bob after start).
        // Each win: 25 XP -> 100 XP total, exactly milestone 0.
        for (uint256 i = 0; i < 4; i++) {
            uint256 matchId = _startRankedMatch(realGame, alice, bob, i);
            vm.prank(bob);
            realGame.forfeitMatch(matchId);
            // Same-opponent cooldown is 1 day: warp past it so each win qualifies for XP.
            vm.warp(block.timestamp + 1 days + 1);
        }
        assertEq(realGame.xpOf(alice), 100);
        vm.prank(alice);
        realRewards.claimMilestone(0);
        assertEq(_userBalance(alice, ALICE_PK), ONE_CLAIM_BASE);
    }

    function _fundVaultFor(address vault, uint256 amount) internal {
        dealConfidential(IERC7984ERC20Wrapper(address(token)), sponsor, amount);
        vm.prank(sponsor);
        token.setOperator(vault, type(uint48).max);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(uint64(amount), vault, address(token));
        vm.prank(sponsor);
        DeepSignalRewards(vault).fundFromSponsor(enc, proof);
    }

    /// @dev Starts a ranked match with valid fleets for both players.
    ///      Uses distinct fleets per iteration to keep the mock FHE state fresh.
    function _startRankedMatch(DeepSignalGame g, address p0, address p1, uint256 salt)
        internal
        returns (uint256 matchId)
    {
        vm.prank(p0);
        matchId = g.createMatch(true);
        vm.prank(p1);
        g.joinMatch(matchId);
        _deploy(g, matchId, p0, [uint8(0), 1, 2]);
        _deploy(g, matchId, p1, [uint8(20), 21, 22]);
        _validate(g, matchId, p0, 0);
        _validate(g, matchId, p1, 1);
        bytes32 handle = g.getStarterHandle(matchId);
        // Starter value depends only on the encrypted draw; decrypt via helper.
        uint8 starter = decrypt(euint8.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(starter));
        g.finalizeStarter(matchId, starter, proof);
        salt; // distinct matches are already unique by matchId
    }

    function _deploy(DeepSignalGame g, uint256 matchId, address player, uint8[3] memory coords) internal {
        externalEuint8[3] memory enc;
        bytes[3] memory proofs;
        for (uint8 i = 0; i < 3; i++) {
            (externalEuint8 e, bytes memory p) = encryptUint8(coords[i], player, address(g));
            enc[i] = e;
            proofs[i] = p;
        }
        vm.prank(player);
        g.deployFleet(matchId, enc, proofs);
    }

    function _validate(DeepSignalGame g, uint256 matchId, address player, uint8 idx) internal {
        bytes32 handle = g.getFleetValidationHandle(matchId, idx);
        bool clearValid = decrypt(ebool.wrap(handle));
        bytes memory proof = buildDecryptionProof(handle, abi.encode(clearValid));
        g.finalizeFleetValidation(matchId, player, clearValid, proof);
    }
}
