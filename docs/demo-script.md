# Demo Script — 3 Minutes

A 3-minute walkthrough of DEEP SIGNAL for a screen recording. Total
runtime target: **3:00**. Each segment states what to show and what to
say. Anything marked TBD needs the Sepolia deploy and the frontend to
exist first.

## 0:00–0:25 — The problem

**Show:** A plain on-chain Battleship board, or a block explorer with
plaintext ship coordinates visible in a transaction.

**Say:**

> "Battleship is a game of hidden information. But on a public
> blockchain, there is no hidden information. Every ship placement is a
> public transaction — your opponent can read your board before the
> first shot. The game is over before it starts."

**Point:** Public chain + hidden-information game = broken game.

## 0:25–0:55 — Proof it is real (contracts already deployed — do NOT redeploy)

**Show:** Terminal `./scripts/check.sh` passing 68/68 (pre-recorded,
sped up 2x), then Etherscan Sepolia: DeepSignalGame
0x870757eEA236Fe0cD45c7013d97E09AEbFc800A4 and DeepSignalRewards
0x24507972Eaa0e9e14d2e35F909B284588054aCB6, both "Contract Source Code
Verified". Zoom the verified badge.

**Say:**

> "This is live on Sepolia today. Both contracts verified on Etherscan,
> 68 Foundry tests passing, and the rewards are paid in cUSDT — a
> confidential ERC-7984 token, so winnings stay private too." 

## 0:55–1:35 — The battle

**Show:** The frontend, two players (two browser windows or two
wallets). Player A places ships — show the encrypted input being
submitted, not plaintext coordinates. Player A attacks (a public
coordinate); show the pending decryption state, then the hit/miss
result appearing — hit/miss is public, so it appears for everyone;
what stays hidden is the fleet.

**Say:**

> "Ships go on-chain encrypted. The contract resolves the attack
> without ever seeing the board — the maths happens on ciphertext. The
> result is revealed by public decryption. A block explorer sees a
> match happened and whether each shot hit. It never sees the fleet."

**Point:** This is the core demo — encrypted placement, blind
resolution, public outcome, private board.

## 1:35–2:00 — SONAR PULSE

**Show:** Player B uses SONAR PULSE on a row. The count (0–3 ships in
that row) appears in Player B's window only; Player A's window shows
only that a SONAR was used, and which row.

**Say:**

> "SONAR PULSE is the twist — two charges per match, a row scan of the
> enemy board. The count is decrypted for the scanner alone. Your
> opponent knows you looked, and which row. They don't know what you
> saw."

## 2:00–2:30 — P2E rewards

**Show:** Match ends; XP is awarded (win +20, completion +5). The
milestone panel shows progress toward 100 XP; a claim is redeemed and
cUSDT arrives in the winner's wallet — with the balance visible only
to them.

**Say:**

> "Ranked matches earn SIGNAL XP. Hit a milestone — 100, 200, 300, 500
> XP — and you unlock confidential cUSDT claims from the reward vault.
> Your winnings are encrypted, just like your board."

**Note:** The default claim is 1 whole cUSDTMock per claim
(`rewardPerClaim = 1`, owner-settable) — quote that default on camera,
and note the sponsor can change it.

## 2:30–3:00 — Why Zama

**Show:** Architecture diagram ([architecture.md](architecture.md)) or
the repo README.

**Say:**

> "None of this needs a trusted server. The encryption is Zama FHEVM —
> the contract computes on encrypted data, the access control list
> decides who can decrypt, and the rewards are confidential tokens.
> The battlefield is public. The fleet is not."

## How to record it (practical setup)

**Format that wins:** real person on camera (required — AI video/voice
is disqualified). Face cam small in a corner the whole video, screen
full-frame. Hook in the first 3 seconds: open on a missile hit +
"SHIP DESTROYED", then rewind to the problem. Judges decide fast.

**Tools:** OBS Studio (free) — scene 1: display capture + webcam corner;
record 1080p30, mic test first, quiet room, face a window for light.
Record each segment as a separate take; edit in CapCut/Premiere/DaVinci.
Add burned-in captions (many judges watch muted).

**Pre-stage everything (do not record setup live):**
1. Vault funded (~50 cUSDT) and one claim already verified to move tokens.
2. Filming wallet at 100+ XP with milestone 1 unclaimed, so the claim
   segment is one click. (4 ranked wins; forfeit wins count 25 XP.)
3. A live match already started: fleets deployed + validated, starter
   chosen, enemy fleet positions known to you (you placed both), one
   ship already hit. On camera you fire the killing shots.
4. Two browser profiles side by side (wallet A left, wallet B right),
   both on the hosted site, hard-refreshed, tour dismissed.
5. Tabs pre-opened: Etherscan game, Etherscan rewards, terminal with
   check.sh output ready, README.
6. Notifications off, .env/keys/passwords nowhere on screen, wallet
   popups rehearsed so signatures look smooth.

**Editing the waits:** relayer public-decrypt takes 30-60s+ on Sepolia.
Show ONE pending state honestly (~4s, "the relayer is decrypting —
only the outcome, never the fleet"), then cut to the result. Never
fake a result; cutting dead time is standard demo practice.

**Segment checklist:**
1. [ ] 0:00 Hook: missile hit + tagline, face on camera.
2. [ ] 0:05 Problem: plaintext board on a public chain.
3. [ ] 0:25 Proof: check.sh 68/68 (2x speed) + Etherscan verified x2.
4. [ ] 0:55 Battle: encrypted placement recap, attack, pending, hit.
5. [ ] 1:35 SONAR: count in scanner window only, opponent sees usage.
6. [ ] 2:00 Rewards: XP, milestone, claim, decrypt balance (+1 cUSDT).
7. [ ] 2:30 Why Zama + close: live URL on screen, tagline.
8. [ ] Export 1080p, captions burned in, upload unlisted/public,
       test the link logged-out, total runtime <= 3:00.
