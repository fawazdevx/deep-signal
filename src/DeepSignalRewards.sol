// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin-contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin-contracts/utils/ReentrancyGuard.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice Minimal interface the rewards vault needs from the game contract.
interface IDeepSignalGame {
    function xpOf(address player) external view returns (uint256);
}

/// @title DEEP SIGNAL rewards vault (sponsor-funded, ERC-7984 confidential payouts)
/// @notice Players earn SIGNAL XP in the game contract (ranked matches only).
///         Milestones: 100 XP -> 1 claim, 200 XP -> 2 claims,
///         300 XP -> 3 claims, 500 XP -> 5 claims (cumulative entitlements
///         per milestone, one claim per milestone per season).
///         Each claim pays `rewardPerClaim` whole cUSDTMock tokens, converted
///         to base units with the token's live `decimals()` — never hardcoded.
/// @dev Payouts use the real ERC-7984 interface (IERC7984.confidentialTransfer
///      with an euint64 amount). There is NO ERC-20 approve/allowance/
///      transferFrom anywhere in this contract: ERC-7984 has operators, not
///      allowances. The per-claim amount is public config, so the payout
///      amount is built with FHE.asEuint64 (trivial encryption of a public
///      value); what stays confidential is every holder's balance.
///      If a payout call reverts, the claim is recorded as Failed — NOT burned —
///      and the same claimMilestone() call retries it. A silent zero-transfer
///      (vault funded but balance below the claim, which ERC-7984 caps to 0
///      without reverting) cannot be detected onchain; the sponsor must keep
///      the vault funded and monitor the token's ConfidentialTransfer events.
///      See contracts/README-ERC7984.md.
contract DeepSignalRewards is ZamaEthereumConfig, Ownable, ReentrancyGuard {
    // ------------------------------------------------------------------------
    // Milestones (XP threshold -> number of claims that milestone grants)
    // ------------------------------------------------------------------------
    uint256 public constant MILESTONE_COUNT = 4;
    uint256[4] public MILESTONE_XP = [100, 200, 300, 500];
    uint8[4] public MILESTONE_CLAIMS = [1, 2, 3, 5];

    enum ClaimStatus {
        None, // never claimed
        Paid, // paid out
        Failed // payout reverted; entitlement preserved, retryable
    }

    // ------------------------------------------------------------------------
    // Errors / events
    // ------------------------------------------------------------------------
    error ZeroAddress();
    error MilestoneOutOfRange(uint256 milestone);
    error NotEligible(address player, uint256 milestone, uint256 xp, uint256 required);
    error AlreadyClaimed(address player, uint256 season, uint256 milestone);
    error SeasonCapExceeded(uint256 season, uint256 requested, uint256 remaining);
    error AmountOverflow(uint256 amount);

    event SeasonStarted(uint256 indexed seasonId, uint256 capBaseUnits);
    event SeasonCapUpdated(uint256 indexed seasonId, uint256 newCap);
    event RewardPerClaimUpdated(uint256 newRewardPerClaim);
    event GameUpdated(address indexed game);
    event TokenUpdated(address indexed token);
    event ClaimPaid(address indexed player, uint256 indexed season, uint256 indexed milestone, uint256 amountBaseUnits);
    event ClaimFailed(
        address indexed player, uint256 indexed season, uint256 indexed milestone, uint256 amountBaseUnits
    );
    event VaultFunded(address indexed sponsor, euint64 amount);

    // ------------------------------------------------------------------------
    // Storage
    // ------------------------------------------------------------------------
    IDeepSignalGame public game;
    IERC7984 public token;

    uint256 public seasonId;
    /// @notice Whole tokens paid per claim (e.g. 1 = 1 cUSDT). Converted to
    ///         base units at claim time with token.decimals().
    uint256 public rewardPerClaim = 1;
    /// @notice Max base units payable in the current season (0 = uncapped).
    uint256 public seasonCap;
    uint256 public seasonPaid;

    // player => season => milestone index => status
    mapping(address => mapping(uint256 => mapping(uint256 => ClaimStatus))) public claims;

    constructor(address game_, address token_) Ownable(msg.sender) {
        if (game_ == address(0) || token_ == address(0)) revert ZeroAddress();
        game = IDeepSignalGame(game_);
        token = IERC7984(token_);
    }

    // ------------------------------------------------------------------------
    // Admin (season config only)
    // ------------------------------------------------------------------------
    /// @notice Start a new season. Resets the season-paid counter; claims are
    ///         keyed by season, so a new season re-opens all milestones.
    function startSeason(uint256 newSeasonId, uint256 capBaseUnits) external onlyOwner {
        seasonId = newSeasonId;
        seasonCap = capBaseUnits;
        seasonPaid = 0;
        emit SeasonStarted(newSeasonId, capBaseUnits);
    }

    function setSeasonCap(uint256 capBaseUnits) external onlyOwner {
        seasonCap = capBaseUnits;
        emit SeasonCapUpdated(seasonId, capBaseUnits);
    }

    function setRewardPerClaim(uint256 newRewardPerClaim) external onlyOwner {
        rewardPerClaim = newRewardPerClaim;
        emit RewardPerClaimUpdated(newRewardPerClaim);
    }

    function setGame(address game_) external onlyOwner {
        if (game_ == address(0)) revert ZeroAddress();
        game = IDeepSignalGame(game_);
        emit GameUpdated(game_);
    }

    function setToken(address token_) external onlyOwner {
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC7984(token_);
        emit TokenUpdated(token_);
    }

    // ------------------------------------------------------------------------
    // Funding
    // ------------------------------------------------------------------------
    /// @notice Sponsor funding path. The sponsor first wraps underlying USDT
    ///         into cUSDTMock, then calls token.setOperator(vault, until) once,
    ///         then calls this function with an amount encrypted for the TOKEN
    ///         contract with the VAULT as the input-proof user:
    ///         encryptUint64(amount, vaultAddress, tokenAddress). The proof's
    ///         user is whoever calls the token (this vault), not the sponsor
    ///         EOA — that is how FHE.fromExternal binds inputs submitted by
    ///         an intermediary contract. No ERC-20 allowance is involved:
    ///         ERC-7984 uses operators.
    function fundFromSponsor(externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        nonReentrant
        returns (euint64 transferred)
    {
        transferred = token.confidentialTransferFrom(msg.sender, address(this), encryptedAmount, inputProof);
        emit VaultFunded(msg.sender, transferred);
    }

    /// @notice The vault's confidential balance handle (opaque). Only parties
    ///         the token ACL allows can decrypt it.
    function vaultBalance() external view returns (euint64) {
        return token.confidentialBalanceOf(address(this));
    }

    // ------------------------------------------------------------------------
    // Claims
    // ------------------------------------------------------------------------
    /// @notice Base units (smallest token units) paid per claim, computed
    ///         from the token's live decimals — never hardcoded.
    function claimAmountBaseUnits() public view returns (uint256) {
        uint8 decimals = token.decimals();
        return rewardPerClaim * (10 ** uint256(decimals));
    }

    /// @notice Claim one milestone (or retry a previously failed claim).
    /// @dev Checks: XP threshold, not already Paid, season cap.
    ///      The claim is marked Paid BEFORE the external token call, and
    ///      flipped to Failed if the payout reverts — so a failed payout
    ///      never burns the entitlement; calling claimMilestone again retries.
    function claimMilestone(uint256 milestone) external nonReentrant {
        if (milestone >= MILESTONE_COUNT) revert MilestoneOutOfRange(milestone);
        uint256 xp = game.xpOf(msg.sender);
        if (xp < MILESTONE_XP[milestone]) {
            revert NotEligible(msg.sender, milestone, xp, MILESTONE_XP[milestone]);
        }
        ClaimStatus status = claims[msg.sender][seasonId][milestone];
        if (status == ClaimStatus.Paid) revert AlreadyClaimed(msg.sender, seasonId, milestone);

        uint256 amount = claimAmountBaseUnits();
        if (amount > type(uint64).max) revert AmountOverflow(amount);
        if (seasonCap != 0 && seasonPaid + amount > seasonCap) {
            revert SeasonCapExceeded(seasonId, amount, seasonCap - seasonPaid);
        }

        claims[msg.sender][seasonId][milestone] = ClaimStatus.Paid;
        if (_payout(msg.sender, uint64(amount))) {
            seasonPaid += amount;
            emit ClaimPaid(msg.sender, seasonId, milestone, amount);
        } else {
            claims[msg.sender][seasonId][milestone] = ClaimStatus.Failed;
            emit ClaimFailed(msg.sender, seasonId, milestone, amount);
        }
    }

    /// @dev Attempts the confidential payout. Returns false (instead of
    ///      reverting) when the token call reverts — e.g. vault balance not
    ///      yet initialized (ERC7984ZeroBalance) — so the caller can record
    ///      the claim as Failed/retryable.
    function _payout(address to, uint64 amountBaseUnits) internal returns (bool) {
        euint64 amount = FHE.asEuint64(amountBaseUnits);
        FHE.allowThis(amount);
        // The token contract itself must be allowed to use the amount handle
        // for its internal FHE ops (tryDecrease/select/add); without this the
        // ACL reverts. Transient: only for this transaction.
        FHE.allowTransient(amount, address(token));
        try token.confidentialTransfer(to, amount) returns (euint64) {
            return true;
        } catch {
            return false;
        }
    }

    // ------------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------------
    function claimStatus(address player, uint256 season, uint256 milestone) external view returns (ClaimStatus) {
        return claims[player][season][milestone];
    }

    /// @notice Whether each milestone is currently claimable for a player
    ///         (eligible by XP and not already Paid this season).
    function claimableMilestones(address player) external view returns (bool[4] memory claimable) {
        uint256 xp = game.xpOf(player);
        for (uint256 i = 0; i < MILESTONE_COUNT; i++) {
            claimable[i] = xp >= MILESTONE_XP[i] && claims[player][seasonId][i] != ClaimStatus.Paid;
        }
    }

    /// @notice Total claims a player is entitled to at their current XP
    ///         (sum of MILESTONE_CLAIMS over reached milestones).
    function totalEntitledClaims(address player) external view returns (uint256 total) {
        uint256 xp = game.xpOf(player);
        for (uint256 i = 0; i < MILESTONE_COUNT; i++) {
            if (xp >= MILESTONE_XP[i]) total += MILESTONE_CLAIMS[i];
        }
    }

    /// @notice Number of claims already Paid for a player this season.
    function paidClaims(address player) external view returns (uint256 total) {
        for (uint256 i = 0; i < MILESTONE_COUNT; i++) {
            if (claims[player][seasonId][i] == ClaimStatus.Paid) total += MILESTONE_CLAIMS[i];
        }
    }
}
