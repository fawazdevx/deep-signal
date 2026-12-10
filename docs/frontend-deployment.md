# Frontend Deployment

> The frontend (`frontend/`, React + TypeScript + Vite + Tailwind) is
> owned by a separate builder. This doc records the deployment notes
> that builder needs from the contract side. Anything marked TBD is
> for that builder to confirm.

## Target: Vercel

The frontend is Vercel-ready by design: a static Vite build, no server
component in this repo.

```bash
cd frontend
npm install
npm run build        # produces frontend/dist/ (git-ignored)
```

Vercel settings (to be confirmed by the frontend builder):

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` (or `vite build`) |
| Output directory | `dist` |
| Root directory | `frontend/` (if the repo root is deployed) |
| Node version | 18+ |

## Environment variables (Vercel dashboard)

The frontend needs the deployed contract addresses and the Sepolia RPC
endpoint. **Do not hardcode addresses in the frontend source** — read
them from environment variables and update them after deploy.

| Variable | Value | Source |
|---|---|---|
| `VITE_SEPOLIA_RPC_URL` | Sepolia RPC URL | Infura/Alchemy |
| `VITE_GAME_CONTRACT_ADDRESS` | Deployed game contract | `deployments/sepolia.json` → `game` (after deploy) |
| `VITE_VAULT_CONTRACT_ADDRESS` | Deployed vault (`DeepSignalRewards`) | `deployments/sepolia.json` → `rewards` (after deploy) |
| `VITE_CUSDT_ADDRESS` | `0x4E7B06D78965594eB5EF5414c357ca21E1554491` | Verified (see [erc7984.md](erc7984.md)) |

Variable names are **suggested, not final** — the frontend builder
decides the exact `VITE_*` names. The rule is: addresses come from
`deployments/sepolia.json`, never from a guess. ABIs live in
`out/DeepSignalGame.sol/DeepSignalGame.json` and
`out/DeepSignalRewards.sol/DeepSignalRewards.json` (see
[contracts.md](contracts.md)).

Key frontend behaviours the contracts require:

- **Async pending states everywhere:** fleet validation, the starter
  draw, and attack reveals are all KMS public-decryption callbacks.
  Poll `fleetValidationPending`, `getMatch(...).started`, and
  `isAttackPending` / `pendingAttack` and show a pending state until
  the callback lands.
- **SONAR is a row scan:** `useSonar(matchId, row)` (row 0..4);
  decrypt the count via `getSonarCount` + user-decryption. It is not
  a 3×3 area scan.
- **Attack coordinates are public** `uint8` values; hit/miss is public
  (`AttackRevealed` event). Only the fleet and the SONAR count are
  private.

## Before first Vercel deploy

- [ ] Contracts deployed to Sepolia and addresses recorded.
- [ ] Frontend builds locally (`npm run build` passes).
- [ ] Wallet connection works against Sepolia.
- [ ] FHEVM SDK initialises against Sepolia (not the mock stack).
- [ ] Decryption pending states are handled in the UI (async
      Gateway/KMS round-trip — see [known-limitations.md](known-limitations.md)).

## Notes

- `frontend/dist/` and `frontend/node_modules/` are git-ignored; Vercel
  builds from source.
- No secrets belong in frontend env vars — only public addresses and
  RPC URLs. The deployer key never leaves Fawaz's PC.
- Preview deployments per PR are fine; production deploys should point
  at the real Sepolia addresses only.
