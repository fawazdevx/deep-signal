# P2E Rewards

> Verified from `src/DeepSignalRewards.sol` and the `out/` ABI.
> Contract name is **`DeepSignalRewards`** (earlier docs called it
> `RewardVault`).

## Overview

Ranked matches earn SIGNAL XP. XP milestones unlock confidential
cUSDTMock reward claims, paid from a sponsor-funded reward vault.

```mermaid
flowchart LR
    RANKED[Ranked match] --> XP[SIGNAL XP in DeepSignalGame]
    XP --> MILE[Milestone reached]
    MILE --> CLAIM[claimMilestone in DeepSignalRewards]
    CLAIM --> VAULT[DeepSignalRewards vault]
    VAULT --> CUSDT[cUSDTMock → player]
```

The game contract never calls the vault. The vault reads XP from the
game via `IDeepSignalGame.xpOf(player)` when a player claims.

## SIGNAL XP (Ranked only)

| Event | XP |
|---|---|
| Complete a ranked match | +5 |
| Win | +20 |
| Loss | +5 |
| Draw | +8 |

Totals: win = 25 XP, loss = 10 XP, draw = 13 XP each. Practice
matches earn no XP. A forfeiter earns 0 XP. XP is withheld (0) for a
match that does not qualify under the daily cap (10/day) or the
same-opponent cooldown (1 day) — see
[gameplay-rules.md](gameplay-rules.md).

## Milestones

| Cumulative XP | Claims granted by this milestone | Cumulative claims entitled |
|---|---|---|
| 100 | 1 | 1 |
| 200 | 2 | 3 |
| 300 | 3 | 6 |
| 500 | 5 | 11 |

Milestones are indexed 0..3 (`MILESTONE_XP = [100, 200, 300, 500]`,
`MILESTONE_CLAIMS = [1, 2, 3, 5]`). Each milestone is claimable **once
per season** (`ClaimStatus`: `None` / `Paid` / `Failed`); a new season
re-opens all milestones. `claimableMilestones(player)` returns which
milestones are currently claimable; `totalEntitledClaims(player)` and
`paidClaims(player)` give the cumulative counts.

## Claim amounts

Each claim pays `rewardPerClaim` **whole** cUSDTMock tokens —
**default 1** (`rewardPerClaim() → 1`, owner-settable via
`setRewardPerClaim`). The amount is flat across milestones; it does
not scale with tier. It is converted to base units at claim time with
the token's **live** `decimals()`:

```solidity
claimAmountBaseUnits() = rewardPerClaim * 10 ** token.decimals()
```

Never hardcoded to 6 or 18. With cUSDTMock (6 decimals) the default
claim is 1,000,000 base units. The per-claim amount is public config;
what stays confidential is every holder's balance. The sponsor may
change `rewardPerClaim` (owner only) — do not promise players a
specific amount beyond the current on-chain value.

## Season cap

`seasonCap` is the max base units payable in the current season;
**`0` = uncapped**. The deploy script starts season 1 uncapped
(`startSeason(1, 0)`). The owner can set a cap with `setSeasonCap`
or start a new season with `startSeason(newSeasonId, capBaseUnits)`,
which resets `seasonPaid` to 0. A claim that would exceed the cap
reverts with `SeasonCapExceeded(season, requested, remaining)`.

## Vault funding (sponsor flow)

The vault holds cUSDTMock funded by a sponsor. There is no ERC-20
approve/allowance anywhere — ERC-7984 uses **operators**.

1. Sponsor obtains cUSDTMock on Sepolia: wrap USDTMock via the
   cUSDTMock wrapper (`wrap(to, amount)` — a normal ERC-20 `approve`
   **is** needed for the underlying USDTMock only), or receive it from
   the Zama testnet faucet / registry flow (exact acquisition steps to
   be verified on Fawaz's PC).
2. Sponsor calls `token.setOperator(vaultAddress, until)` once,
   authorising the vault to move their cUSDTMock until `until`.
3. Anyone calls the vault:

   ```solidity
   fundFromSponsor(externalEuint64 encryptedAmount, bytes inputProof)
       returns (euint64 transferred);
   ```

   which does
   `token.confidentialTransferFrom(sponsor, vault, encryptedAmount, inputProof)`
   and emits `VaultFunded(sponsor, amount)` (amount is an opaque
   handle).

   **Input-proof binding:** the sponsor must encrypt the funding
   amount with **`user = vaultAddress`, `target = tokenAddress`**
   (`encryptUint64(amount, vaultAddress, tokenAddress)`). The proof is
   bound to whoever calls the token — the vault contract, not the
   sponsor EOA — so encrypting with the sponsor as user fails input
   verification (`InvalidSigner`).

4. The vault's confidential balance can be read (opaque handle) via
   `vaultBalance()` → `token.confidentialBalanceOf(vault)`.

## Claim flow

1. Player reaches a milestone (XP tracked in `DeepSignalGame`).
2. Player calls `claimMilestone(milestone)` (0..3). The vault checks:
   XP threshold (`NotEligible` if short), not already `Paid`
   (`AlreadyClaimed`), milestone in range (`MilestoneOutOfRange`),
   amount fits in `uint64` (`AmountOverflow`), season cap
   (`SeasonCapExceeded`).
3. The claim is marked `Paid` **before** the token call. The payout
   builds the amount with `FHE.asEuint64` (trivial encryption of a
   public value), `FHE.allowThis(amount)`, and — the subtle part —
   `FHE.allowTransient(amount, address(token))`, because the token
   performs FHE ops on the handle internally; without the transient
   grant the call reverts with `ACLNotAllowed`. Then
   `token.confidentialTransfer(to, amount)` (bare-`euint64` overload).
4. On success `seasonPaid` increases and `ClaimPaid(player, season,
   milestone, amountBaseUnits)` is emitted. On revert (e.g. vault
   balance never initialised → `ERC7984ZeroBalance`) the claim is
   flipped to `Failed` and `ClaimFailed(...)` is emitted — the
   entitlement is **not burned**; calling `claimMilestone` again
   retries it.
5. The player's balance is encrypted (ERC-7984) — only they can see
   it. A claim's **amount in base units is public** (it is in the
   `ClaimPaid` event and is derived from public config); the
   **balance** is confidential.

**Silent-zero caveat:** if the vault is funded but its balance is
below the claim amount, ERC-7984 caps the transfer to 0 **without
reverting** — the claim records as `Paid` with 0 actually transferred,
and this cannot be detected on-chain. The sponsor must keep the vault
funded and monitor the token's `ConfidentialTransfer` events. See
[contracts/README-ERC7984.md](../contracts/README-ERC7984.md).

## Economy risks

- **Vault drain:** if claim amounts are too generous relative to
  funding, the vault empties and later players get nothing. Mitigation:
  fixed claim amounts (`rewardPerClaim`), a season cap, funding sized
  to expected claims, and a sponsor-refill path (`fundFromSponsor`).
  An underfunded vault produces silent 0-transfers (see above), not
  reverts — monitor funding.
- **XP farming:** two players could farm XP by playing throwaway
  ranked matches. Mitigations **landed in the contracts**: daily
  qualifying cap (10 ranked completions/player/day), same-opponent
  cooldown (1 day), and forfeit earns 0 XP. Stats/Elo still move on
  non-qualifying matches; only XP is withheld.
- **Practice abuse:** practice earns nothing, by design.

## Staked tiers (Bronze only, separate from milestones)

Milestone claims above are sponsor-funded and free to the player. There
is also an opt-in **staked** mode: Bronze only, 3 cUSDT entry per player,
winner 80% (4.8), platform 20% (1.2), draw refunds both entries, rating
gate < 1200. It lives in `DeepSignalGame` (escrow + payout), not in this
vault, and is feature-flagged OFF in the frontend until a live staked
match has been tested. Full design, operator flow, and the silent-0
limitations: [staked-tiers.md](staked-tiers.md).

## What is public vs private

| Item | Visibility |
|---|---|
| XP earned / milestones | Public (progression score) |
| Claim redeemed (that it happened) | Public (`ClaimPaid` / `ClaimFailed` events) |
| Claim amount (base units) | Public (in the event; derived from public `rewardPerClaim` + live decimals) |
| Player's cUSDTMock balance | Confidential (ERC-7984) |
| Vault balance | Confidential (ERC-7984 balance; `vaultBalance()` returns an opaque handle) |
