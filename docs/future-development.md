# Future Development

Ideas beyond the current scope. Nothing here is committed; items are
roughly ordered by value.

## Near term (after Sepolia deploy works)

- [x] Fill in every TBD in these docs from the real ABI and deploy
      output (addresses, signatures, gas, claim amounts) — done for
      everything the contracts determine; Sepolia addresses and gas
      still wait on the real deploy.
- [ ] Manual Sepolia walkthrough recorded end to end (see
      [demo-script.md](demo-script.md)).
- [ ] Gas optimisation pass on the game contract once real Sepolia
      costs are known.
- [ ] Timeout rules for stalled matches (manual `forfeitMatch`
      exists; there is no timeout yet).
- [ ] Frontend polish: decryption pending states, SONAR warnings
      (re-scanning the same row), match history.

## Gameplay

- [ ] Larger boards / more ships as a mode (e.g. 7×7, 5 ships).
- [ ] Ranked ladders / seasons with XP resets.
- [ ] Spectator mode: watch a match's public metadata without seeing
      either board.
- [ ] Tournaments: bracketed ranked play with a prize pool from the
      vault.
- [ ] Ship variety: different ship sizes with different hit counts.

## Privacy & protocol

- [ ] Audit of the game contracts before any mainnet-equivalent use.
- [ ] Confidential matchmaking: hide who is queued until a match
      starts.
- [ ] Cross-chain / other FHEVM networks if Zama ships them.

## Economy

- [x] Decide claim amounts and vault funding policy; publish them in
      [p2e-rewards.md](p2e-rewards.md) — default 1 whole cUSDTMock per
      claim (`rewardPerClaim = 1`, owner-settable), season 1 uncapped.
- [ ] Sponsor dashboard: vault balance, claims paid, XP distribution.
- [ ] Real token rewards if/when a mainnet deployment is ever
      considered (out of scope for Sepolia testnet).

## Tooling

- [ ] CI: run `./scripts/check.sh` on every push (once the push
      blocker is resolved).
- [ ] `forge coverage` in CI once verified with the mock stack.
- [ ] Automated Sepolia smoke test (deploy to a throwaway, play one
      match, tear down) — Fawaz's PC only.
