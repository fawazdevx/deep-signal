# DEEP SIGNAL — Zama Season 5 submission pack (updated 2026-12-13)

Deadline: **Dec 14, 2026, 23:59 AOE** (= Dec 15, 12:59 WAT).
Submit at: https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming
(linked as "Submit here" from https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)

Requirements (official page): smart contract + frontend, working demo on a
website, clear documentation, 3-minute real-person video pitch (AI video/voice
not considered), X thread/article introducing the project.

## Links to paste into the form

- Live demo: https://deepsignals.vercel.app
- Repo: https://github.com/fawazdevx/deep-signal  <!-- MUST be public, or judges cannot open it -->
- Game (Sepolia, verified): https://sepolia.etherscan.io/address/0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4
- Rewards vault (Sepolia, verified): https://sepolia.etherscan.io/address/0x24507972Eaa0e9e14d2e35F909B284588054aCB6
- Video: TODO (real person, max 3:00, per docs/demo-script.md; host on X, YouTube, or Loom only — X link preferred; other hosts are not considered)
- X thread: TODO (draft below; must tag @zama and use #ZamaDeveloperProgram; publish before submitting, paste URL)
- Project name field: DEEP SIGNAL (caps, not deep-signal)
- Leaderboard field: Yes, with my GitHub and X profile

## Project description (form-ready, 140 characters max — 134 used)

Naval warfare only possible with FHE: encrypted fleets, homomorphic attacks, private sonar, ERC-7984 rewards. The fleet is not public.
<!-- Bronze staked tier is built but flagged off on the hosted site until the
two-wallet live test passes; do not claim it live in the video/X post/form
before that proof and the STAKED_TIERS_ENABLED flip. -->

## X thread (final, stop-slop rewrite 2026-12-14; attach video to post 1)

1/ Battleship on a public chain does not work. You place your ships in a
transaction, your opponent reads the transaction, game over before the first
shot. I built DEEP SIGNAL so the placements stay hidden. The battlefield is
public. The fleet is not.

2/ You submit your fleet as @zama FHEVM encrypted inputs. The contract stores
ciphertext. When you fire, it checks your shot against the encrypted fleet
and decrypts one thing: hit or miss, with a proof the contract verifies.

3/ SONAR PULSE lets you scan an enemy row. You learn how many ships sit in
that row. Your opponent sees that you scanned and learns nothing else. A
transparent chain gives you no way to split information like that.

4/ Encrypted randomness picks who shoots first. The contract verifies a
decryption proof before it records any result, so neither player can fake a
hit. I run no server. The chain settles every dispute.

5/ Ranked wins earn SIGNAL XP. Hit a milestone and you claim ERC-7984 cUSDT
from a sponsor vault. You can decrypt your own balance. Nobody else can read
it.

6/ It runs on Sepolia with verified contracts and 68 passing tests.
Play: https://deepsignals.vercel.app
Code: https://github.com/fawazdevx/deep-signal
Built for Zama Developer Program Season 5, Confidential Gaming.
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
- [x] Repo made public BEFORE the X thread posts (done 2026-12-13 evening, verified logged-out 200); README top shows live demo + verified addresses
- [ ] Video recorded (real person, 3:00, docs/demo-script.md), uploaded, link works logged-out
- [ ] X thread published with @zama tag + #ZamaDeveloperProgram, link works logged-out
- [ ] Form submitted at forms.zama.org before Dec 14 23:59 AOE; screenshot the confirmation
