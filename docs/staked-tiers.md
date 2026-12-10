# Staked Tiers — Bronze Only

> **Status:** implemented in `src/DeepSignalGame.sol` (Bronze only), **feature-flagged
> OFF in the frontend** (`STAKED_TIERS_ENABLED = false` in
> `frontend/src/lib/network.ts`). Flip it to `true` only after a full live
> staked match has been tested on Sepolia: create → both pay → play →
> winner paid 80%. The contracts enforce the rules either way; the flag
> only hides the tier UI.
>
> Staked matches are a **new deployment**: the game contract now takes the
> cUSDT token in its constructor (`new DeepSignalGame(token)`), so the
> previously deployed Sepolia game contract cannot run staked matches.
> Redeploy with `script/Deploy.s.sol` (see below) — new addresses, new
> `deployments/sepolia.json`, vault funding unchanged.

## The locked numbers (Bronze only)

| Item | Value |
|---|---|
| Tier | Bronze (tier id `0`) — the only tier. Any other tier id reverts `InvalidTier`. |
| Entry per player | **3 whole cUSDT** (`BRONZE_ENTRY_WHOLE = 3`) |
| Pot (both entries) | **6 cUSDT** |
| Winner | **80% of the pot = 4.8 cUSDT** (`WINNER_BPS = 8000`) |
| Platform | **20% of the pot = 1.2 cUSDT** (`PLATFORM_BPS = 2000`) |
| Draw | Both players refunded their full **3 cUSDT** entry; platform gets **0** |
| Forfeit | Winner gets 80%, platform gets 20% (forfeiter loses their entry) |
| Cancel before start | Every paid entry refunded in full; platform gets 0 |
| Rating gate | Effective rating **< 1200** for **both** creator and joiner (`BRONZE_MAX_RATING = 1200`, revert `TierNotEligible`) |
| Match type | Ranked only. Practice is always free. |

All amounts are computed in token base units from the token's **live**
`decimals()` — never hardcoded:

```solidity
bronzeEntryBaseUnits() = 3 * 10 ** token.decimals()   // 3_000_000 at 6 decimals
winnerAmount  = pot * 8000 / 10000                    // 4_800_000
platformAmount = pot * 2000 / 10000                   // 1_200_000
```

Free ranked and practice matches are untouched by tier logic: `createMatch` /
`joinMatch` take no entry, need no token operator, and `getStakedSummary`
reports `staked = false, entryBaseUnits = 0` for them.

## Rating gate — why it exists

Without it, a strong player could farm Bronze against new players forever.
Bronze is for rating < 1200 (new players start at 1000). The gate is
enforced **onchain** in `createStakedMatch` and `joinStakedMatch`
(`TierNotEligible(player, rating, 1200)`); the frontend only hides the
card, it does not decide eligibility. As a player wins, their Elo rises
and they are promoted out of Bronze. Silver/Gold tiers (with higher
rating bands) are a future addition, not a hidden code path.

## Platform address

`platform` is the address receiving the 20% share. It is initially the
deployer/owner (`msg.sender` in the constructor) and is owner-settable
via `setPlatformAddress(newPlatform)` (zero address rejected,
`PlatformUpdated` event). The token is likewise owner-settable via
`setToken(newToken)` (zero rejected, `TokenUpdated` event).

## Entry collection (operator flow)

This mirrors `DeepSignalRewards.fundFromSponsor` exactly — no new FHE
flow was invented. ERC-7984 has **operators, not allowances**.

1. Player obtains cUSDTMock (wrap USDTMock, or testnet faucet flow — see
   [p2e-rewards.md](p2e-rewards.md)).
2. Player calls `token.setOperator(gameAddress, until)` **once**,
   authorising the game contract to pull their cUSDTMock until `until`.
   The frontend does this with `approveGameOperator()` (`until` = uint48
   max); the Lobby shows it as step 1 before creating a staked match.
3. The frontend encrypts the entry amount with
   `encryptUint64(entryBaseUnits, gameAddress, tokenAddress)` — **user =
   the game contract** (it is the contract calling the token),
   **target = the token contract**. Encrypting with the player as user
   fails input verification, exactly as in `fundFromSponsor`.
4. Player calls `createStakedMatch(0, encryptedEntry, inputProof)` or
   `joinStakedMatch(matchId, encryptedEntry, inputProof)`. The game
   calls `token.confidentialTransferFrom(player, address(this), ...)`,
   pulling the entry into escrow, and emits `StakedEntryPaid`.

## Payout flow

On match finish, `_recordResult` calls `_settleStake` (independently of
XP qualification — money owed is money owed, even if the match does not
qualify for XP under the daily cap / same-opponent cooldown):

- **Win / forfeit:** payee 0 = winner (80%), payee 1 = platform (20%).
- **Draw:** payee 0 = player 0 refund (3 cUSDT), payee 1 = player 1 refund.
- **Cancel:** `_refundEntries` pays back every paid entry in full.

Payouts use the same pattern as `DeepSignalRewards._payout`:
`FHE.asEuint64(amount)` + `FHE.allowThis(amount)` +
`FHE.allowTransient(amount, address(token))`, then
`token.confidentialTransfer(payee, amount)` inside `try/catch`.
`StakedPayout(matchId, payee, amount, platformShare)` is emitted per
successful payout; `StakedPayoutSettled(matchId)` once both are paid.

### Payout failure is retryable, never burned

If either payout reverts (e.g. the game's confidential balance was never
initialised in the token it is currently pointing at),
`StakedPayoutFailed(matchId, payee, amount)` is emitted and the match
records `stakePayoutPending = true`. Anyone can retry with
`claimStakedPayout(matchId)` — it pays only the still-unpaid payees,
never twice. `claimStakedPayout` reverts `NoStakedPayoutPending` once
everything is settled. This is covered by
`test_stakedPayoutFailureRetryable` in `test/DeepSignalGame.t.sol`
(token swapped to an empty wrapper before the finish, swapped back,
retried).

## Known limitations (read before going live)

- **Silent-0 entry (cannot be detected onchain).** The entry amount is
  encrypted, so the contract cannot verify the encrypted value equals
  3 cUSDT — and if a player's balance is below the entry, ERC-7984 caps
  `confidentialTransferFrom` to **0 without reverting**, while the game
  records `entryPaid = true`. Mitigations, in order: (1) the frontend
  decrypts the player's cUSDT balance (`confidentialBalanceOf` +
  user-decrypt) and blocks the entry if it is below 3 cUSDT
  (`hasEntryBalance` in `useGameActions.ts`); (2) verify the first live
  staked match's escrow by decrypting the game's balance and the
  players' balances after both entries; (3) a player who encrypts less
  than the entry only underfunds a pot they themselves may win, and a
  short pot makes the winner payout fail → pending → retryable, not
  silently lost. Do **not** claim onchain detection of a silent-0
  entry — none is implemented.
- **Silent-0 payout.** Same ERC-7984 behaviour on the payout side: if
  the escrow is short (e.g. a silent-0 entry), a payout can transfer 0
  without reverting and be recorded as paid. The balance check above
  and the live escrow verification are the mitigations.
- **No match timeout.** As with free matches, a staked match can stall
  if an opponent never deploys or never moves; the entry stays in
  escrow until the match finishes or is cancelled. Cancel before start
  refunds; after start only forfeit ends it.
- **Rating is coarse Elo** (any gap < 400 = 50/50), so the 1200 gate is
  approximate, not a precise skill band.
- **Platform is a single owner address** (no timelock/multisig/pause).
  Changing it is an owner-only call; whoever holds the owner key can
  redirect the 20% share.

## Frontend

- `STAKED_TIERS_ENABLED = false` in `frontend/src/lib/network.ts` —
  flip to `true` only after the live test. While false, the Lobby shows
  only free Practice/Ranked; the Battle page still shows the Bronze
  badge/pot for a match that is staked onchain (it reads
  `getStakedSummary`), because that state is a fact about the match,
  not a creation flow.
- Lobby: Bronze card ("3 cUSDT entry · Winner 4.8 · Platform 1.2 ·
  Rating < 1200"), step 1 approve-operator, step 2 create.
- Battle: staked badge + pot; join panel for a staked match asks for
  the operator approval, then joins with an encrypted entry; a
  "Retry payout" button appears when a payout is pending after finish.
- Errors go through `lib/errors.ts` (`TierNotEligible`,
  `InvalidTier`, `MatchAlreadyStaked`, `EntryAlreadyPaid`,
  `NoStakedPayoutPending`, `TokenNotSet`) — plain language only, never
  raw SDK/RPC text.

## Redeploy steps (Fawaz deploys himself)

Staked tiers require the **new game contract** — the Sepolia deployment
from 2026-12-10 (`0xF4f15A9C…`) cannot run them.

```bash
cd ~/hack-projects/deep-signal
git pull
./scripts/check.sh          # forge test 68 passed, incl. 12 staked tests
./scripts/deploy.sh         # Deploy.s.sol now wires the token into DeepSignalGame
```

`Deploy.s.sol` deploys `DeepSignalGame(token)` (live cUSDTMock on
Sepolia, mock on local) then `DeepSignalRewards(game, token)` as before,
starts season 1 uncapped, and writes `deployments/11155111.json`.
Then:

1. Copy the new game/rewards addresses into `deployments/sepolia.json`
   and `docs/contract-addresses.md`, commit + push.
2. `cd frontend && npm run dev` — `gen:abi` picks up the new ABI.
3. **Live test with two wallets, flag still OFF in the repo:**
   fund both wallets with cUSDTMock (wrap + operator approval), then
   temporarily flip `STAKED_TIERS_ENABLED = true` locally (do not
   commit yet), create a Bronze match, join, play to a win, and verify
   by decrypting balances: winner +4.8 cUSDT net, platform +1.2,
   loser −3. Also play one draw and confirm both refunds.
4. Only after that passes, commit the flag flip, and fund the rewards
   vault as before (unchanged flow).

## Tests

`test/DeepSignalGame.t.sol` — 12 staked tests (68 total in the repo,
all passing at last check):

- `test_stakedCreateJoinCollectsEntries` — both entries land in escrow.
- `test_stakedWinPayout80_20` — winner +4.8, platform +1.2, settled.
- `test_stakedDrawRefundsBoth` — both refunded in full, platform 0.
- `test_stakedForfeitPaysWinner80_20`
- `test_stakedCancelRefundsBoth` / `test_stakedCancelBeforeJoinRefundsCreator`
- `test_stakedRatingGateCreate` / `test_stakedRatingGateJoin` — rating
  ≥ 1200 reverts `TierNotEligible` on both paths.
- `test_stakedInvalidTierRejected`, `test_stakedFreeJoinRejected`
  (free `joinMatch` cannot enter a staked match).
- `test_freeMatchHasNoStake` — free matches need no entry/operator.
- `test_stakedPayoutFailureRetryable` — payout failure leaves the
  entitlement pending and the retry pays exactly once.
