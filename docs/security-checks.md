# Security Checks — DEEP SIGNAL contracts

> Run 2026-12-10 against the contracts as deployed to Sepolia
> (`DeepSignalGame` `0xF4f15A9C313767513546dD2Fa04878A6B114CbFF`,
> `DeepSignalRewards` `0xdf080a50fe94C15EDD0Ce4A9409e046abada96eD`,
> block 12310683). No contract logic was modified for this check and
> nothing was redeployed. Findings that need a contract change are
> documented here, not fixed — the deployed contracts are immutable.

## 1. Tools run

| Check | Result |
|---|---|
| `forge build` (Foundry 1.10.1, solc 0.8.27) | Pass. One pre-existing lint warning only: `block.timestamp` use in `DeepSignalGame.sol:522` (`_recordResult` daily-cap / cooldown logic). Timestamp is used for a 1-day anti-farming window, not for randomness. |
| `forge test` | **56 passed, 0 failed** (was 49; 7 new security tests added, §2). Suites: `DeepSignalGameTest` 39, `DeepSignalRewardsTest` 14, `FHECounterTest` 3. |
| `forge fmt --check` | Pass (exit 0). |
| Slither | **Not available.** `slither` is not installed; `pipx` and `cargo` are also absent, so it was not installed (no network installs performed). Run `pipx install slither-analyzer` on a machine with pipx and re-run: `slither src/`. |
| Aderyn | **Not available.** `aderyn` is not installed and there is no Rust toolchain on this machine. Install from https://github.com/Cyfrin/aderyn and run `aderyn src/`. |

## 2. Tests added (2026-12-10)

All in `test/DeepSignalGame.t.sol` and `test/DeepSignalRewards.t.sol`,
following the existing `FhevmTest` style (in-memory cleartext mock, not
the live coprocessor/KMS). All 7 pass.

### `DeepSignalGameTest`

- `test_sonarDoesNotConsumeTurn` — SONAR on your turn leaves the turn
  with the same player, `attacksUsed` unchanged, and the player can
  still attack that turn. **Pass.**
- `test_noPlaintextFleetCoordinateInEventsOrReverts` — Records all logs
  emitted by create/join/deploy/validate for fleets `[7,13,23]` /
  `[3,9,19]` and asserts no 32-byte word in any log data or topic
  equals the ABI encoding of any fleet coordinate. Also captures the
  `AlreadyAttacked` revert data for a repeat attack and asserts the
  same. Attack coordinates themselves are public by design and are
  not fleet coordinates. **Pass.**
- `test_finalizeValidationProofCannotReplayAcrossMatches` — A KMS proof
  built for match A's fleet-validation handle does not finalise match
  B's validation (`checkSignatures` fails); match B stays pending.
  **Pass.**
- `test_finalizeValidationProofCannotReplayTwice` — Finalising the same
  fleet validation a second time reverts `NoFleetValidationPending`.
  **Pass.**
- `test_outOfTurnAndRepeatAttacksRevert` — Non-turn player attack
  reverts `NotYourTurn`; repeating an already-attacked coordinate on
  the next turn reverts `AlreadyAttacked`. **Pass.**

### `DeepSignalRewardsTest`

- `test_doubleClaimSameMilestoneReverts` — Claiming milestone 1 twice
  reverts `AlreadyClaimed`; balance and `seasonPaid` unchanged after
  the second attempt (no double payout). **Pass.**
- `test_underfundedVaultClaimIsFailedNotPaidAndRetryable` — Vault never
  funded (balance uninitialised): the token call reverts, the claim is
  recorded `Failed` (not `Paid`), `seasonPaid` stays 0, and the same
  claim retries successfully after funding. **Pass.** This covers the
  *revert* path only — see the confirmed bug below for the
  *partial-funding* path, which does not revert.

Pre-existing coverage that these build on (not re-added):
`test_fleetValidationBadProofReverts`, `test_attackRevealBadProofReverts`
(tampered clear value + valid proof reverts), `test_duplicateClaimRejected`,
`test_failedPayoutIsRetryable`, `test_opponentCannotDecryptFleet`,
`test_thirdPartyCannotDecryptFleet`, `test_sonarCountRequesterOnly`.

## 3. Confirmed bug: silent-0 payout on a partially funded vault

**Status: confirmed in the Foundry mock, contract NOT fixed (deployed
and immutable). Do not rely on `ClaimStatus.Paid` as proof that tokens moved.**

Reproduction (mock environment, `DeepSignalRewardsTest` with
`GameStub` XP):

1. Deploy `DeepSignalRewards` with the OZ `ERC7984ERC20WrapperMock`
   token (6 decimals; 1 claim = 1,000,000 base units).
2. Fund the vault with **500,000** base units — less than one claim —
   via the documented operator flow (`setOperator(vault, max)`, then
   `fundFromSponsor` with the amount encrypted for the vault).
3. Give Alice 100 XP and call `claimMilestone(0)` as Alice.

Observed:

- `claimStatus(alice, season 1, milestone 0)` == `Paid` (1)
- `seasonPaid()` == 1,000,000
- Alice's confidential balance == **0**

Root cause: `DeepSignalRewards._payout` treats "the token call did
not revert" as success. ERC-7984 caps an underfunded
`confidentialTransfer` to 0 **without reverting**, so the claim is
marked `Paid`, `seasonPaid` is inflated by the full claim amount, and
the entitlement is burned — the player cannot retry
(`AlreadyClaimed` would revert) and the tokens never arrive.

Mitigations (operational, no contract change possible on the deployed
vault):

- Fund the vault generously — well above the season's expected claims —
  and verify after every claim that the claimant's confidential balance
  actually increased (decrypt it) and that the token's
  `ConfidentialTransfer` events match `ClaimPaid` events.
- For any future (redeployed) vault: check the vault's confidential
  balance onchain before marking `Paid`, or make `_payout` verify the
  transfer by reading the recipient balance before/after (requires a
  second decryption round and is itself subtle — design it carefully,
  do not bolt it on).

## 4. Known remaining risks

- **Match timeout / griefing (highest).** There is no timeout before a
  match starts or while an attack/fleet-validation is pending. An
  opponent who never deploys, never finalises, or never reveals can
  stall a match forever. `forfeitMatch` only works after the match has
  started. Any future contract version needs a per-phase deadline with
  auto-forfeit.
- **Coarse Elo.** `_expectedScoreBps` uses integer division on the
  exponent (`diff / 400`), so any rating gap under 400 counts as 50/50.
  Acceptable for a hackathon leaderboard; not a real rating system.
- **Fleet-deploy batch-proof reuse unproven on live Sepolia.** The
  frontend encrypts 3 fleet coordinates in one SDK call and reuses a
  single `inputProof` 3×. Tests encrypt each coordinate separately.
  If `deployFleet` reverts on Sepolia, switch to per-coordinate
  encrypts.
- **`finalize*` callbacks are callable by anyone.** This is by design:
  only a valid KMS proof bound to that exact handle and clear value
  passes `checkSignatures` (proven by the replay tests in §2). The
  residual risk is griefing by front-running a legitimate finalise —
  harmless, since the result is identical — not forgery.
- **Owner centralisation.** The deployer owns both contracts and can
  change caps, cooldowns, reward amounts, and the game/token addresses
  in the vault. There is no timelock, multisig, or pause. For a
  production deployment the owner should be a multisig with a timelock.
- **`getTopPlayers` is O(n²) in a view.** Fine for tens of players;
  it will get expensive (and eventually unusable) with a large player
  base. An indexer is the proper fix.
- **Own fleet not re-decrypted on refresh.** Frontend-only: the fleet
  is kept in React memory, so a page refresh loses the fleet view
  until the player re-decrypts. (`userDecryptMany` exists but is never
  called.)
- **No fuzz / invariant tests yet.** `foundry.toml` sets `fuzz.runs =
  256` but no fuzz or invariant test exists. The named tests above
  cover the listed properties; property-based coverage is still missing.
- **Dead code ships in `src/`:** `FHECounter.sol` is unused by the game
  and should be removed or moved out of `src/` before a production cut.

## 5. What still needs a human / external audit

- Run Slither and Aderyn (both unavailable here — see §1) and
  triage every high/medium finding.
- A manual audit of the FHE-specific surface: ACL grants on every
  `FHE.allow` / `allowThis` / `allowTransient`, the
  `makePubliclyDecryptable` handles, and the `checkSignatures` call
  sites — the mock KMS stands in for the real KMS key, so proof
  verification against the live Gateway/KMS must be exercised on
  Sepolia end to end (fleet validation, starter draw, attack reveal).
- Verify the silent-0 payout behaviour against the live Sepolia
  cUSDTMock wrapper (same OZ code path as the mock, but confirm on
  the real token before funding the vault for real players).
- Review the frontend's encrypted-input lifecycle (batch proof reuse,
  `getLogs` from block 0) as part of the same audit — out of scope for
  this file.
