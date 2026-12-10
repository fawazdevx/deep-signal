# Foundry + FHEVM: How the Fit Was Resolved

This doc records how the Foundry/FHEVM toolchain fit was resolved for
DEEP SIGNAL, so nobody has to re-derive it. It is a build log, not a
tutorial.

## The question

Can Zama FHEVM contracts be built and tested with Foundry (`forge
build` / `forge test`), or does the project need a different toolchain
(Hardhat, a custom setup)?

## The answer

**Yes — Foundry is officially supported**, via Zama's
**fhevm-react-template** (Foundry + `forge-fhevm` `FhevmTest` + `forge
test` with a cleartext mock stack). Foundry 1.10.1 is the contract
toolchain for this repo throughout.

## What was verified (2026-12-10)

- `forge build` passes: solc 0.8.27, Cancun, `@fhevm-solidity` 0.11.1.
- `forge test` passes: **49/49** — 34 `DeepSignalGame`, 12
  `DeepSignalRewards`, 3 FHECounter smoke.
- Contracts use `ZamaEthereumConfig`. `SepoliaConfig` is removed in
  FHEVM 0.11.x — do not re-add it.

## The breakage: Soldeer short-rev git dependencies

The first attempt pinned `forge-fhevm` as a Soldeer git dependency with
a short revision. That broke: Soldeer could not resolve the short rev
as a git dependency, and the install failed. Lesson: **Soldeer git deps
with short revisions are unreliable — use git submodules for
revision-pinned git dependencies instead.**

## The fix: submodules for git deps, Soldeer for versioned packages

| Dependency | Mechanism | Pin |
|---|---|---|
| `@fhevm-solidity` 0.11.1 | Soldeer | version in `foundry.toml` |
| `forge-std` 1.14.0 | Soldeer | version in `foundry.toml` |
| OpenZeppelin contracts 5.1.0 | Soldeer | version in `foundry.toml` |
| `@encrypted-types` 0.0.4 | Soldeer | version in `foundry.toml` |
| `forge-fhevm` | **Git submodule** | rev `eba232440117cf17e0f45be7a337b5dd64a50635` |
| OpenZeppelin confidential-contracts | **Git submodule** | rev `6edd293165d6dc1fd29fffaa391b370b1888a70d` |

Submodules live in `dependencies/` and are declared in `.gitmodules`.
`./scripts/setup.sh` runs `git submodule update --init` so a fresh
clone gets them.

## Full pin table

| Item | Version |
|---|---|
| Foundry (`forge`/`cast`/`anvil`) | 1.10.1 |
| solc | 0.8.27 |
| EVM version | Cancun |
| `@fhevm-solidity` | 0.11.1 |
| `forge-fhevm` | rev `eba2324` (full: `eba232440117cf17e0f45be7a337b5dd64a50635`) |
| `forge-std` | 1.14.0 |
| OpenZeppelin contracts | 5.1.0 |
| OpenZeppelin confidential-contracts | rev `6edd293` (full: `6edd293165d6dc1fd29fffaa391b370b1888a70d`) |
| `@encrypted-types` | 0.0.4 |

## The mock-stack limitation

`forge test` with `FhevmTest` runs against an **in-memory cleartext
mock**, not the real coprocessor/KMS. This is by design in Zama's
template: it makes tests fast and deterministic. It means:

- Passing tests prove logic, not real FHE behaviour.
- Real Sepolia verification is a separate, manual step on Fawaz's PC.

See [testing.md](testing.md) and [known-limitations.md](known-limitations.md).

## Reproducing the setup

```bash
./scripts/setup.sh     # forge soldeer install + submodule init
forge build
forge test             # expect 49/49 (34 game + 12 rewards + 3 FHECounter)
```

If `forge soldeer install` fails on a git dep, check that the dep is a
submodule, not a Soldeer git entry — that was the original breakage.
