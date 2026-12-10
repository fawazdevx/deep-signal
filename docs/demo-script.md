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

## 0:25–0:55 — Deployment

**Show:** Terminal — `./scripts/check.sh` passing, then the deploy
command (recorded from Fawaz's PC; do not fake a deploy):

```bash
forge script script/Deploy.s.sol \
  --rpc-url $SEPOLIA_RPC_URL \
  --account deployer \
  --broadcast \
  --verify
```

Then Etherscan Sepolia showing the verified game contract.

**Say:**

> "DEEP SIGNAL deploys with Foundry. One script, keystore-based signing,
> verified on Etherscan. The game contract, the reward vault — and the
> rewards are paid in cUSDT, a confidential token, so winnings stay
> private too."

**Note:** This segment can only be recorded after a real deploy. Until
then, show the local `forge build` / `forge test` pass instead and say
so.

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

## Screen-recording sequence (checklist)

1. [ ] Terminal: `forge build` + `forge test` passing (local).
2. [ ] Terminal: deploy command + Etherscan verification (Sepolia,
      after real deploy).
3. [ ] Frontend: two-player match, encrypted placement.
4. [ ] Frontend: attack → pending → hit/miss (public result).
5. [ ] Frontend: SONAR PULSE, scanner-only count.
6. [ ] Frontend: match end, XP, milestone claim, cUSDT received.
7. [ ] Architecture diagram / README close.

## Recording notes

- Record at 1080p, two browser windows side by side for the battle
  segment.
- Expect decryption latency on Sepolia (async Gateway/KMS) — leave
  the pending state visible; it is part of the story, not a flaw to
  edit out.
- Do not show private keys, keystore passwords, or `.env` contents on
  screen.
