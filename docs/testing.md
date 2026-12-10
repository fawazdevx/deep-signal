# Testing

## What is verified today

| Check | Command | Result (2026-12-10) |
|---|---|---|
| `forge build` | `forge build` | Passes (solc 0.8.27, Cancun) |
| `forge test` — full suite | `forge test` | **49/49 passing**: 34 `DeepSignalGame`, 12 `DeepSignalRewards`, 3 FHECounter smoke |

The game contracts are landed (`src/DeepSignalGame.sol`,
`src/DeepSignalRewards.sol`, `script/Deploy.s.sol`, commit `3e1416a`).
Tests cover match lifecycle, fleet validation, starter draw, attacks,
win/draw/forfeit, SONAR, XP/Elo math, anti-farm caps, milestones,
claims, funding, and the ERC-7984 payout subtleties
(`allowTransient`, funding input-proof binding).

## The mock-stack caveat

`forge test` uses `forge-fhevm`'s `FhevmTest` harness: an **in-memory
cleartext mock** of FHEVM. Encrypted values are effectively plaintext
under the hood. Consequences:

- Tests run fast and synchronously; there is no coprocessor, KMS, or
  Gateway involved.
- A passing test proves **logic correctness** (turns, win detection,
  XP math), not real FHE behaviour.
- Bugs that only appear with real encryption, async decryption, or real
  gas costs will **not** be caught here.
- Real verification happens on Sepolia, on Fawaz's PC — see
  [sepolia-deployment.md](sepolia-deployment.md).

## Test strategy (implemented with the game contracts)

| Layer | What it covers | Tool |
|---|---|---|
| Unit | Match creation, placement validation, turn order, attack resolution, win/draw detection, SONAR charges, XP math, milestone unlocks | `forge test` + `FhevmTest` |
| Property / fuzz | Invariants: board always has 3 ships, charges never go negative, XP is monotonic, draw triggers at exactly 12 attacks each | `forge test` (fuzz runs = 256 in `foundry.toml`) |
| Integration | Full match playthrough: create → place → 12+ turns → win/draw → XP → claim | `forge test` |
| Manual Sepolia | Real deploy, real FHEVM, real decryption latency, real cUSDTMock claim | Fawaz's PC walkthrough |
| Frontend | UI against local anvil + Sepolia | Frontend builder |

## Invariants tested (checklist — verified in `test/`)

- [x] A board always contains exactly 3 ships after placement.
- [x] An attack outside the 5×5 board reverts.
- [x] Only the player whose turn it is can attack.
- [x] SONAR charges start at 2 and never go below 0.
- [ ] SONAR does not consume the attack for the turn. (Enforced in
  code — `useSonar` does not touch `turn` — but no named test asserts
  it yet.)
- [x] Win triggers exactly when the 3rd ship is found.
- [x] Draw triggers exactly after 12 attacks each with no winner.
- [x] XP: win = 25 total, loss = 10, draw = 13 (completion + outcome).
- [x] Milestones unlock at exactly 100 / 200 / 300 / 500 XP.
- [x] A claim cannot be redeemed twice for the same milestone in a season.
- [x] Vault cannot pay out more than it holds (silent-0 behaviour documented; claim retry on revert).
- [ ] No plaintext coordinate appears in any event or revert. (True by
  construction — events carry only match ids, coords of *attacks*
  (public by design), rows, and booleans — but no test asserts on
  event contents yet.)

## Commands

```bash
forge test            # all tests
forge test -vvv       # verbose with traces
forge test --match-test <name>   # a single test
forge coverage        # coverage (TBD: verify it works with the mock stack)
./scripts/check.sh    # build + test + fmt check
```

## What is NOT yet verified

- Fuzz/property tests (the checklist above is covered by unit +
  integration tests; dedicated fuzz tests are not yet written).
- Sepolia end-to-end walkthrough.
- Gas measurements on Sepolia.
- `forge coverage` behaviour with `FhevmTest` (TBD: verify it works
  with the mock stack).
