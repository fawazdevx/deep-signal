# Known Limitations

Honest list of what does not work yet, what is weaker than it looks,
and what is blocked. Updated 2026-12-10.

## Deployment & repo

| Limitation | Detail |
|---|---|
| **Not deployed to Sepolia** | No game contracts are deployed. `deployments/sepolia.json` is all `null`. Never claim otherwise. |
| **GitHub push blocked** | `gh` is not logged in on this VM and no remote is configured. The repo is local-only until Fawaz provides a remote/auth. |
| **Game contracts landed** | `src/DeepSignalGame.sol` + `src/DeepSignalRewards.sol` landed (commit `3e1416a`), 49 tests pass. ABI-dependent docs are now verified from `out/`. |
| **Deploy script landed** | `script/Deploy.s.sol` exists; writes `deployments/<chainId>.json`. Not yet run on Sepolia. |

## Testing

| Limitation | Detail |
|---|---|
| **Mock stack, not real FHEVM** | `forge test` uses an in-memory cleartext mock (`FhevmTest`). Passing tests prove logic, not real FHE behaviour. Real verification requires Sepolia. |
| **Game-logic tests** | 49 tests pass (34 game + 12 rewards + 3 FHECounter smoke). They run on the cleartext mock stack — see below. |
| **No gas measurements** | Real Sepolia gas costs for FHE operations are unknown until a real deploy. |
| **No audit** | Sepolia code is unaudited testnet code. Do not treat it as production-grade. |

## FHEVM behaviour on Sepolia

| Limitation | Detail |
|---|---|
| **Async decryption** | Decryption via Gateway/KMS is a round-trip, not instant. The UI must handle pending states; players will wait seconds (exact latency TBD from a real run). |
| **Coprocessor/KMS dependency** | If Zama's Sepolia infra is down or slow, the game is down or slow. |
| **Metadata is public** | Match existence, turn order, timing, and outcomes are visible on-chain. Only the board, results content, and reward amounts are private. |

## Game design (open questions)

- **No timeout for stalled matches.** A match ends by win, draw, or
  manual forfeit (`forfeitMatch`); a player who stops playing stalls
  the match. A timeout rule is future work.
- **Live KMS/Gateway behaviour.** Exact decryption latency and ACL
  grant lifetimes on Sepolia are TBD from a real run.
- **Gas costs.** Real Sepolia gas for FHE operations is TBD from a
  real deploy.

Resolved from the contracts (no longer open): ship placement rules
(3 single-cell ships, coords < 25, distinct), ranked entry cost
(none), claim amounts (`rewardPerClaim`, default 1 whole cUSDTMock
per claim, owner-settable), anti-XP-farming mitigations (daily
qualifying cap 10, same-opponent cooldown 1 day, forfeit earns 0 XP),
randomness (FHE `randEuint8(2)` for the starter), SONAR behaviour
(row scan returning a count 0..3).

## Economy

- cUSDTMock on Sepolia is a test token with no real value.
- The reward vault must be funded by a sponsor; an empty vault means
  claims fail (or, worse, silently transfer 0 — see
  [p2e-rewards.md](p2e-rewards.md)). Funding size is the sponsor's
  decision; the default claim is 1 whole cUSDTMock per claim
  (`rewardPerClaim = 1`, owner-settable).
