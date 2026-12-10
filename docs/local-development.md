# Local Development

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Foundry (`forge`, `cast`, `anvil`) | 1.10.1 | `forge --version` |
| Node.js | 18+ (for the frontend builder) | `node --version` |
| Git | any recent | `git --version` |

Install Foundry via `foundryup` if missing; `./scripts/setup.sh`
checks for it and tells you what to do.

## Setup

```bash
git clone https://github.com/<owner>/deep-signal.git   # TBD: push blocked, see README
cd deep-signal
./scripts/setup.sh
```

`setup.sh` checks for `forge` and `node`, runs
`forge soldeer install`, and runs `git submodule update --init` so the
`forge-fhevm` and `openzeppelin-confidential-contracts` submodules are
present. It does not deploy anything and touches no secrets.

## Daily commands

```bash
forge build          # compile
forge test           # run tests (cleartext mock stack)
forge test -vvv      # verbose, with traces
forge fmt            # format contracts
forge fmt --check    # check formatting (CI-style)
./scripts/check.sh   # build + test + fmt check, with a pass/fail summary
```

## Anvil (local chain)

```bash
anvil
```

Anvil gives you a local chain with funded test accounts. Useful for
manual end-to-end testing of the deploy script and the frontend against
a local node. Notes:

- Anvil state is ephemeral; `.anvil-state.json` is git-ignored if you
  dump state with `--dump-state`.
- **Anvil does not run the real FHEVM coprocessor/KMS.** Contracts
  deployed to anvil behave like the `forge test` mock stack, not like
  Sepolia. See [local-development vs Sepolia](#local-vs-sepolia).
- Deploy script against anvil:

  ```bash
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
  ```

  The anvil default deployer key is a well-known test key — never use
  it anywhere else. On a local chain the script deploys mock USDTMock
  + mock cUSDTMock wrapper (on Sepolia it uses the live registry
  addresses instead).

See also [`deployments/LOCAL.md`](../deployments/LOCAL.md).

## Local vs Sepolia

| Aspect | Local (`forge test` / anvil) | Sepolia |
|---|---|---|
| FHE backend | In-memory cleartext mock | Real coprocessor + KMS + Gateway |
| Decryption | Synchronous | Asynchronous (Gateway round-trip) |
| Gas | Mock / local estimates | Real Sepolia gas |
| cUSDTMock | Mock wrapper deployed by the deploy script on local chains (`ERC7984ERC20WrapperMock` + `ERC20Mock` underlying) | Real, at the verified addresses |
| Latency | Instant | Seconds to longer for decryption |

## Environment variables

Copy `.env.example` to `.env` for local work that needs an RPC URL.
**Never commit `.env`.** Deployment uses the Foundry keystore
(`cast wallet import`), not a raw private key in `.env` — see
[sepolia-deployment.md](sepolia-deployment.md).
