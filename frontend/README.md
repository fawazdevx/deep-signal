# DEEP SIGNAL — Frontend

React + TypeScript + Vite + Tailwind CSS 4. Wallet: wagmi v3 + viem v2 +
RainbowKit v2. Confidentiality: Zama Relayer SDK v3 (`@zama-fhe/sdk` 3.9.2 +
`@zama-fhe/react-sdk` 3.9.2).

## Run

```bash
cd frontend
bun install
bun run dev        # http://127.0.0.1:5173
bun run build      # tsc --noEmit && vite build
bun run typecheck  # tsc --noEmit
```

## Palette — Egyptian blue, stone blue, scarlet red

Tokens live in `src/index.css` (`@theme`). Old cyan/violet/pink palette was
replaced in full; no `cyan-signal` / `violet-signal` token or hardcoded
`#35D9F2` / `#8875FF` / `#FF5C76` remains in `src/`.

| Token | Hex | Use |
|---|---|---|
| `abyss` / `deep` / `surface` / `panel` | `#050D24` / `#0A1E46` / `#102A52` / `#163868` | Dark Egyptian-blue-tinted backgrounds |
| `egyptian` | `#1034A6` | Primary button fills, hero gradients (white text, 10.18:1) |
| `egyptian-bright` | `#5A86FF` | Text accents, links, focus rings (5.77:1 on abyss) |
| `egyptian-mid` | `#3D6BFF` | Fills/gradients only — 4.36:1, never small text |
| `egyptian-light` | `#8FB0FF` | Ship glyphs, brightest accents |
| `stone` / `stone-light` / `stone-dark` | `#59788E` / `#8AA5B8` / `#2E4A5E` | Secondary/neutral, muted text (7.48:1), borders |
| `scarlet` | `#FF2400` | Danger fills, verified hits, attack CTA (never a page background) |
| `scarlet-bright` / `danger` | `#FF5A3C` | Error/hit text on dark (6.22:1) |
| `mint` | `#35D69A` | Kept ONLY for win/success semantics (confirmed, wins, claimable) |
| `ink` | `#F4F7FC` | Primary text (17.95:1 on abyss) |

Known compromises: white text on a solid scarlet attack button is 3.82:1
(passes WCAG AA large/bold text only, so scarlet fills are used only for
large bold labels); `egyptian-bright` on `surface` is 4.26:1, just under AA
normal-text 4.5 — accepted for semibold nav/selected-state labels.

Board semantics: own ships Egyptian blue, verified hits scarlet, misses
stone, selected cell Egyptian with a bright ring. Primary buttons are an
Egyptian gradient (`#1034A6` → `#5A86FF`); the attack CTA is solid scarlet.

## Layout system — one hierarchy, every screen

Defined in `src/index.css` and `src/components/ui.tsx` (see
`UI-IDEAL-STATE.md` for the full Ideal State ladder and criteria).

- **Type scale:** hero title `clamp(2.25rem, 5vw, 3.25rem)`, page title
  `clamp(1.75rem, 3.5vw, 2.25rem)`, panel title 1.125rem, eyebrow
  0.75rem tracked caps, lede 1rem, caption 0.75rem. Every page opens
  with the same `PageHeader` (eyebrow + title + one lede + actions).
  No ad-hoc `text-3xl` page titles remain.
- **Spacing:** page sections stack with `gap-6`, panels pad `p-5/p-6`,
  card grids `gap-3/4`. Shell is `max-w-6xl`.
- **Panels:** three treatments — standard `glass`, `feature` (Egyptian
  accent edge, the one featured panel per screen), `status` (slim
  stone status/alert strip).
- **Header:** one row, 64px — DS sonar mark, wordmark, nav, one status
  chip, wallet control. Mobile collapses behind a menu button; the
  not-deployed message appears exactly once per page, in the per-page
  `DeploymentBanner`, never as a second header strip.
- **Home:** split hero — copy + CTAs left, live illustrative 5×5 board
  right. Join-by-ID is its own card. While undeployed, a single compact
  status strip replaces the stat grid (no "—" placeholder cards).
- **Battle Arena:** command bar (turn + round progress + hits) above
  two boards side by side on desktop; on mobile the order is enemy
  waters → attack actions → own waters → status → SONAR → log.
- **Typography:** Inter / Space Grotesk self-hosted via
  `@fontsource/inter` + `@fontsource/space-grotesk` (no Google Fonts
  dependency); system-font fallback remains.

## Pinned versions (verified compatible with React 19)

| Package | Version |
|---|---|
| react / react-dom | 19.3.1 |
| vite | 8.4.2 |
| tailwindcss / @tailwindcss/vite | 4.3.5 |
| wagmi | 3.7.12 |
| viem | 2.58.10 |
| @rainbow-me/rainbowkit | 2.2.11 |
| @tanstack/react-query | 5.108.7 |
| @zama-fhe/sdk / @zama-fhe/react-sdk | 3.9.2 |
| react-router-dom | 7.18.7 |
| typescript | 5.9.3 |

## Contract addresses — never hardcoded in components

Addresses come from `src/contracts/generated.ts`, produced by
`scripts/generate-abi.mjs` from the Foundry artifacts (`out/`) and the
deployment manifests (`deployments/sepolia.json`, `deployments/31337.json`).
Regenerate with `bun run gen:abi` (runs automatically before `dev`/`build`).
`VITE_GAME_ADDRESS` / `VITE_REWARDS_ADDRESS` / `VITE_CUSDT_ADDRESS` env
overrides win over the manifests. Until Sepolia is deployed, the Sepolia
game/vault addresses are `null` and the UI says so honestly on every screen
instead of pretending matches work.

The Sepolia cUSDTMock (`0x4E7B…4491`) and USDTMock (`0xa7dA…9b0`) addresses
are verified external contracts recorded in `deployments/sepolia.json`; they
arrive through the manifest, not a literal in a component.

## Wallet + FHE wiring

- `src/wallet/config.ts` — wagmi + RainbowKit, chains Sepolia (11155111) and
  local Anvil (31337). RPCs from `VITE_SEPOLIA_RPC_URL` /
  `VITE_LOCAL_RPC_URL`, with public defaults.
- `src/encryption/zamaConfig.ts` — one `ZamaConfig` per chain:
  **Sepolia → `web()` relayer (real FHE); local → `cleartext()`** (the
  official local mock transport — no real encryption, local testing only).
- `src/encryption/fhe.ts` — the game FHE service, verified against the
  installed `@zama-fhe/sdk` 3.9.2 API (this replaced the old fhevmjs /
  relayer-sdk Gen-2 `createInstance` API):
  - `sdk.encrypt({ values: [{ value, type: "euint8" }], contractAddress, userAddress })`
    → `{ encryptedValues, inputProof }` (fleet deployment; the same single
    input proof is passed for all three `externalEuint8` inputs, as in the
    official templates).
  - `sdk.decryption.decryptPublicValues([handle])` → `{ clearValues,
    abiEncodedClearValues, decryptionProof }`. The **real KMS
    `decryptionProof`** is passed to the finalize callbacks — an abi-encoded
    cleartext is NOT a proof and the contract would revert.
  - `sdk.decryption.decryptValues([{ encryptedValue, contractAddress }])` —
    user decryption for the own fleet, own SONAR count, and (via the react
    SDK's `useConfidentialBalance` + `ZamaProvider` in `main.tsx`) the
    owner's cUSDT balance.
- `src/encryption/FheContext.tsx` — lazy per-chain `ZamaSDK` instance.

## How the async pending states are handled

The contract never reveals a result on its own. Fleet validity, the starter
draw, and every attack hit/miss are computed encrypted, marked publicly
decryptable, and only become real when someone calls the finalize/reveal
callback with the KMS proof. `src/hooks/useMatch.ts` (`useRelayerFinalizer`):

1. Polls `getMatch` / fleet status / `pendingAttack` (4 s while live) and
   derives the current `PendingKind`: `fleet-validation` | `starter` |
   `attack` | `none`.
2. When a pending state appears, it public-decrypts the handle through the
   relayer and submits the matching callback (`finalizeFleetValidation` /
   `finalizeStarter` / `revealAttack`) automatically once (auto-verify
   toggle on the battle screen), with a manual **Verify now** retry on
   failure.
3. The UI shows "Verifying battle result…" / "Verifying fleet…" until the
   callback transaction confirms. Attack history is read from onchain
   `AttackRevealed` events only — never from a frontend guess.

Own-fleet coordinates live in React memory only (`src/game/FleetContext.tsx`):
never localStorage, never URLs, never logs; cleared when the match finishes.
The own board shows ships from that in-memory copy; if you deployed from
another tab, the board honestly says it cannot show them.

## Screens

| Route | Screen |
|---|---|
| `/` | Home — hero, modes, how confidentiality works, your stats |
| `/lobby` | Create (Practice/Ranked) / join by match ID, rules |
| `/match/:id/deploy` | Fleet deployment — 5×5 grid, random placement, encrypted confirm |
| `/match/:id` | Battle arena — own + enemy boards, attack confirm, SONAR, verified log, results |
| `/rewards` | SIGNAL XP, level, milestones, confidential cUSDT balance (owner-only) |
| `/leaderboard` | Top players by rating/XP (`getTopPlayers`) |
| `/profile` | Stats, season achievements, recent matches from events |

## Simulate opponent (dev only)

A **Simulate opponent** button appears in the header in dev builds
(`import.meta.env.DEV`). It opens a panel that drives the opponent from
anvil account #1, derived from the well-known anvil test mnemonic
(`test test … junk`) — test-only, local chain only. It submits **real
transactions** from that second wallet: join, deploy a random encrypted
fleet, verify every pending step (fleet validations, starter draw, attack
reveals), and attack a random unattacked cell. Nothing is faked onchain;
the opponent's fleet coordinates are chosen locally and encrypted with the
same SDK path as a real player. Requires local anvil + deployed contracts
(`deployments/31337.json`).

## What does NOT work yet (honest status)

- **Sepolia contracts are not deployed.** `deployments/sepolia.json` has
  null game/vault addresses. The UI renders everywhere but match creation,
  fleet deployment, attacks and claims are disabled on Sepolia until Fawaz
  deploys from his PC and the manifest is filled in.
- **Local Anvil FHE is cleartext.** Plain anvil has no FHEVM coprocessor /
  KMS, so the contracts' FHE calls need the Zama mock stack (e.g. the
  fhevm Hardhat node / devnet) to execute; against a bare anvil the FHE
  writes will revert and the UI surfaces that error. The app is wired for
  the cleartext relayer on chain 31337, which is the correct transport
  once the chain side provides the mock FHE contracts.
- **Public-decryption proofs are untested end-to-end** against a live
  relayer (no Sepolia deployment exists yet). The code passes the real
  `decryptionProof` from `decryptPublicValues` to the callbacks, per the
  SDK 3.9.2 types — verify on Sepolia after deploy.
- **No match discovery.** The game contract has no open-match index, so
  the lobby works by match ID only (shareable reference).
- **Profile win streak / rating history** are not stored onchain per
  match; the profile shows aggregates and wins from `MatchFinished`
  events. Full history needs an indexer (out of scope for this build).
- **No live-browser verification was done** — there is no Chrome in this
  environment. The dev server was checked with `curl` (HTML serves, root
  div present); visual/interaction testing in a real browser is still
  owed.
- **Bundle size warning:** the Zama TFHE/KMS WASM makes the main chunk
  ~1.5 MB (gzip ~440 kB). Vite warns about it; code-splitting the FHE
  SDK behind a dynamic import is a known follow-up.

## Environment

Copy `.env.example` to `.env.local`. Only public addresses / RPC URLs —
never secrets. `VITE_WALLETCONNECT_PROJECT_ID` is optional (injected
wallets work without it; WalletConnect needs a real id from
cloud.reown.com).
