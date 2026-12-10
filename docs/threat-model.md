# Threat Model

Honest accounting of what DEEP SIGNAL protects against, what it does
not, and what it assumes.

## Assets

| Asset | Why it matters |
|---|---|
| Ship positions | The core secret — knowing them wins the game |
| Attack results (hit/miss) | Reveal board information over time |
| SONAR scan results | Reveal the count of ships in one row (0..3) |
| Reward balances / claim amounts | Financial privacy |
| XP / milestones | Progression, low sensitivity |
| Match outcome | Public by design |

## Threats and mitigations

| Threat | Mitigation | Residual risk |
|---|---|---|
| Opponent reads your board from chain data | Boards stored encrypted; FHEVM homomorphic resolution | None, assuming FHEVM holds |
| Spectator / MEV searcher reads the board from the mempool | Placements/attacks submitted as ciphertext; plaintext never in calldata | None for board data; transaction timing is visible |
| Player refuses to reveal / stalls the match | No reveal phase exists (FHE, not commit–reveal); a stalled match can be ended by the *other* player only if the staller forfeits — there is **no timeout rule**, so a match can stall until the stalled player acts | Match can stall indefinitely until a timeout rule is added (future work) |
| Player replays / reuses an encrypted input | `FHE.fromExternal` binds each input proof to the caller; fleet handles are stored per `(matchId, player)` and never read across matches; re-encrypting the same placement yields different ciphertexts | None known for board data |
| Coprocessor / KMS compromise or outage | Out of scope for this repo; relies on Zama infrastructure | Game halts or privacy fails if Zama infra fails |
| Contract bug (logic, ACL grant, vault) | Tests (`forge test`, 49 passing), audit before mainnet-equivalent use; Sepolia is a testnet | Sepolia deployment is unaudited testnet code |
| Vault drain / XP farming | Fixed claim amounts (`rewardPerClaim`), sponsor-sized funding, season cap; anti-farm rules landed: daily qualifying cap (10/day), same-opponent cooldown (1 day), forfeit earns 0 XP | Underfunded vault produces silent 0-transfers (ERC-7984 caps to 0 without reverting) — sponsor must monitor funding |
| Front-running an attack | Attack coordinates are **public** by design; front-running the transaction gains nothing — the hit is computed on-chain against the encrypted fleet, and knowing the coord does not let anyone change the outcome or learn the board | Timing/metadata leakage only |
| Wallet compromise | Player's own opsec; decryption rights tied to their address | Full loss of that player's privacy |
| Deployer misconfiguration (wrong token/vault address) | Deploy checklist in [sepolia-deployment.md](sepolia-deployment.md); verify addresses against the registry | Human error at deploy time |

## What is public (by design or by necessity)

- Match existence, players, turn order, and outcome.
- Attack coordinates and hit/miss results (public by design — the
  board is private, the outcome is not).
- That a SONAR was used, which row was scanned, and how many charges
  remain (but not the count it showed).
- XP earned and milestones reached.
- Transaction timing, frequency, and gas usage.
- The fact that a claim was redeemed and its amount in base units (but not the balance).

## What is NOT protected

- **Metadata / traffic analysis.** When and how often you play is
  visible.
- **Off-chain leaks.** Screenshots, streams, or a player telling their
  opponent their board.
- **Endpoint security.** A compromised browser or wallet defeats
  encryption.
- **Zama infrastructure trust.** The coprocessor, KMS, and Gateway are
  trusted components; this game does not remove that trust, it moves
  it from a game server to Zama.
- **Testnet caveats.** Sepolia is a test network: tokens have no real
  value, and the deployment is unaudited.

## Assumptions

1. Zama FHEVM 0.11.1 behaves as documented.
2. The FHEVM SDK in the browser encrypts correctly.
3. Players do not share their plaintext boards out of band.
4. The deployer follows the deploy runbook and verifies addresses.
5. Sepolia is the target chain; nothing here is mainnet advice.
