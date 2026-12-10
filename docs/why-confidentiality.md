# Why Confidentiality

## The problem with public Battleship

Battleship is a game of hidden information. On a public blockchain, there
is no hidden information: every transaction is visible to everyone,
forever. If ship placements are submitted as plaintext, any opponent — or
any spectator — can read the board before the first shot is fired. The
game is decided before it starts.

Common workarounds all leak or centralise:

| Workaround | Problem |
|---|---|
| Commit–reveal hashes | Hides positions only until reveal; the reveal phase exposes the whole board, and a player can refuse to reveal. |
| Off-chain server holds the board | The server is a trusted third party that can leak, cheat, or go down. The game is no longer on-chain. |
| Encrypt with a shared key | Key management becomes the game; whoever holds the key can read everything, and on-chain verification is impossible. |

## What FHE changes

Fully Homomorphic Encryption lets the smart contract **compute on
encrypted data without decrypting it**. With Zama FHEVM:

- Ship positions are encrypted by the player in the browser and submitted
  as ciphertext.
- The contract resolves an attack by comparing the public attack
  coordinate against the encrypted ship positions — homomorphically.
  The contract never learns where the ships are.
- The hit/miss result is itself an encrypted value, revealed by
  **public decryption** (`revealAttack` → `AttackRevealed` event):
  the outcome is public, the board is not. FHEVM's ACL
  (Access Control List) grants decryption rights only to the entitled
  player for the one result that stays private — the SONAR count.
- Reward balances are ERC-7984 confidential tokens: encrypted balances,
  encrypted transfer amounts.

The result is a game that is **on-chain and verifiable, yet private**.
Nobody — not the opponent, not a spectator, not a block explorer — can
read your fleet.

## What confidentiality buys the players

- **No pre-game cheating.** Your opponent cannot scout your board from
  the mempool or from chain history.
- **No spectator advantage.** Stream sniping the chain is useless; the
  chain has nothing to show.
- **Private winnings.** Your reward balance is not a public leaderboard
  entry.
- **Trustless fairness.** The contract, not a server, decides hits and
  misses — and it decides them blind.

## What confidentiality does not buy

Confidentiality is not invisibility. See
[threat-model.md](threat-model.md) for the honest limits:

- Match metadata is public: who played whom, turn order, attack
  coordinates, hit/miss results, that a match ended, and who won.
  The board and the SONAR count are what stay private.
- Timing and transaction patterns are observable (when you play, how often
  you use SONAR).
- FHEVM decryption is asynchronous on Sepolia — results arrive after a
  Gateway/KMS round-trip, not instantly.
- The security of the whole game rests on the FHEVM coprocessor/KMS and
  the audited contracts; a bug in either breaks the guarantees.

## Why Zama FHEVM specifically

- FHEVM is the production FHE stack for the EVM: encrypted inputs,
  homomorphic computation in-contract, ACL-gated decryption, and a
  browser SDK for the user-decryption flow.
- ERC-7984 (confidential tokens) is built on the same stack, so rewards
  inherit the same privacy model as the game.
- The Foundry workflow is officially supported (fhevm-react-template,
  `forge-fhevm` `FhevmTest`), so contracts can be built and tested with
  `forge test` before touching Sepolia. See
  [foundry-fhevm.md](foundry-fhevm.md).
