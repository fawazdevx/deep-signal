# DEEP SIGNAL — Zama Season 5 submission pack (updated 2026-12-13)

Deadline: **Dec 14, 2026, 23:59 AOE** (= Dec 15, 12:59 WAT).
Submit at: https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming
(linked as "Submit here" from https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)

Requirements (official page): smart contract + frontend, working demo on a
website, clear documentation, 3-minute real-person video pitch (AI video/voice
not considered), X thread/article introducing the project.

## Links to paste into the form

- Live demo: https://deep-signal-ten.vercel.app
- Repo: https://github.com/fawazdevx/deep-signal  <!-- MUST be public, or judges cannot open it -->
- Game (Sepolia, verified): https://sepolia.etherscan.io/address/0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4
- Rewards vault (Sepolia, verified): https://sepolia.etherscan.io/address/0x24507972Eaa0e9e14d2e35F909B284588054aCB6
- Video: TODO (real person, max 3:00, per docs/demo-script.md; host on X, YouTube, or Loom only — X link preferred; other hosts are not considered)
- X thread: TODO (draft below; must tag @zama and use #ZamaDeveloperProgram; publish before submitting, paste URL)
- Project name field: DEEP SIGNAL (caps, not deep-signal)
- Leaderboard field: Yes, with my GitHub and X profile

## Project description (form-ready)

DEEP SIGNAL is a confidential two-player naval strategy game that could not
exist on a transparent chain. On a public blockchain, Battleship is broken:
ship placements are public transactions, so your opponent reads your board
before the first shot. In DEEP SIGNAL, fleets are submitted as Zama FHEVM
encrypted inputs and never exist in plaintext on-chain. Attacks are resolved
homomorphically over the encrypted fleet; only the hit/miss outcome is
publicly decrypted and verified on-chain. SONAR PULSE scans an enemy row and
returns the ship count decrypted for the scanner alone — the opponent knows
you looked, never what you saw. The starting player is chosen by on-chain
encrypted randomness. Ranked play earns SIGNAL XP toward milestone claims
paid in ERC-7984 cUSDT from a sponsor-funded vault, so winnings stay as
private as the fleet. The battlefield is public. The fleet is not.
<!-- Bronze staked tier is built but flagged off on the hosted site until the
two-wallet live test passes; only add a Bronze sentence here after that proof
and the STAKED_TIERS_ENABLED flip. -->

## X thread draft (edit in your voice before posting)

1/ Battleship on a public blockchain is broken — your ship placements are
public transactions, so your opponent reads your board before the first shot.
I built DEEP SIGNAL to fix that. The battlefield is public. The fleet is not.
[video / screenshot]

2/ Fleets go on-chain as @zama FHEVM encrypted inputs. They never exist in
plaintext. Attacks are computed on ciphertext; only hit/miss is publicly
decrypted and verified on-chain.

3/ SONAR PULSE: scan an enemy row, get the ship count — decrypted for you
alone. Your opponent knows you looked. They never learn what you saw. That
selective disclosure is impossible on a transparent chain.

4/ Fairness: the starting player is picked by on-chain encrypted randomness,
and every result is verified with decryption proofs before the game state
moves. No trusted server anywhere.

5/ Rewards are confidential too: ranked matches earn SIGNAL XP toward
milestone claims paid in ERC-7984 cUSDT. Your balance is yours to decrypt —
nobody else's to read.

6/ Live on Sepolia, contracts verified, 68 tests passing.
Play: https://deep-signal-ten.vercel.app
Code: https://github.com/fawazdevx/deep-signal
Built for the Zama Developer Program Season 5 — Confidential Gaming.
@zama #ZamaDeveloperProgram

## Feedback on the Zama Protocol (form field, optional — paste-ready)

Building on FHEVM felt like the first time hidden-information gameplay was
actually possible on-chain. What worked: the Solidity library's encrypted
types and ACL model mapped cleanly to "who may decrypt what", and public
decryption with on-chain proof verification made attack resolution
trustless. Pain points: relayer public-decrypt latency on Sepolia (30-60s+)
dominates game feel and needs careful UX around pending states; ERC-7984
wrapper behaviour surprised us — an underfunded confidentialTransfer silently
caps to 0 instead of reverting, which can burn a reward entitlement; and
reusing one batch input proof across multiple encrypted inputs was hard to
verify from the docs. Better local-to-Sepolia parity in testing tools and
clearer wrapper edge-case documentation would help game developers a lot.

## Pre-submit checklist

- [ ] Bronze two-wallet live test passed; only then flip STAKED_TIERS_ENABLED
      in the repo (hosted build hides Bronze until then — do not claim it live
      in the video/X post before the proof)
- [ ] Rewards vault funded generously (~50 cUSDT) + one claim verified to
      actually move tokens (underfunded claim can record Paid with 0 moved)
- [ ] Filming wallet at 100+ XP with milestone 1 unclaimed before recording
      the claim segment (25 XP per ranked win/forfeit-win; same-opponent
      cooldown withholds XP inside 24h unless changed)
- [ ] Repo made public BEFORE the X thread posts (post 6 links the code; still 404 logged-out when checked 2026-12-13 evening); README top shows live demo + verified addresses
- [ ] Video recorded (real person, 3:00, docs/demo-script.md), uploaded, link works logged-out
- [ ] X thread published with @zama tag + #ZamaDeveloperProgram, link works logged-out
- [ ] Form submitted at forms.zama.org before Dec 14 23:59 AOE; screenshot the confirmation
