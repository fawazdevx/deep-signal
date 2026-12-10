# Local (Anvil) Deployment Notes

How to run DEEP SIGNAL against a local anvil chain for manual testing.

## Start anvil

```bash
anvil
```

Anvil starts a local chain on `http://127.0.0.1:8545` with funded test
accounts. The default deployer key is a well-known test key — **never
use it anywhere except a local anvil instance**.

## Deploy locally

`script/Deploy.s.sol` is landed. On a local chain it deploys mock
USDTMock + mock cUSDTMock wrapper (on Sepolia it uses the live
registry addresses instead):

```bash
forge script script/Deploy.s.sol \
  --rpc-url http://127.0.0.1:8545 \
  --broadcast
```

Broadcast output lands in `broadcast/` (git-ignored). The script also
writes a manifest to `deployments/<chainId>.json`
(`deployments/31337.json` for anvil's default chain id).

## What anvil does and does not give you

| Aspect | Anvil |
|---|---|
| Chain | Local, ephemeral, instant blocks |
| FHE backend | Same cleartext mock as `forge test` — **not** the real coprocessor/KMS |
| Decryption | Synchronous (mock) — real Sepolia decryption is async |
| cUSDTMock | Mock wrapper deployed by the deploy script on local chains (`ERC7984ERC20WrapperMock` + `ERC20Mock` underlying) |
| Gas | Local estimates only |

Anvil is for wiring the frontend and the deploy script, not for proving
FHE behaviour. Real verification happens on Sepolia — see
[`../docs/sepolia-deployment.md`](../docs/sepolia-deployment.md).

## State dumps

```bash
anvil --dump-state .anvil-state.json
```

`.anvil-state.json` is git-ignored.
