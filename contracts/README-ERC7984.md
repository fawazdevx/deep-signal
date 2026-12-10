# ERC-7984 findings — verified against the installed libs

Source of truth: `dependencies/openzeppelin-confidential-contracts/`
(OpenZeppelin Confidential Contracts v0.3.0),
`contracts/interfaces/IERC7984.sol`,
`contracts/interfaces/IERC7984ERC20Wrapper.sol`,
`contracts/token/ERC7984/ERC7984.sol`,
`contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol`.

## ERC-7984 is NOT ERC-20

There is **no `approve` / `allowance` / `transfer` / `transferFrom`** with
plaintext amounts anywhere in the standard. The core interface is:

```solidity
// IERC7984 (draft, OZ Confidential Contracts v0.3.0)
function name() external view returns (string memory);
function symbol() external view returns (string memory);
function decimals() external view returns (uint8);            // recommended 6
function confidentialTotalSupply() external view returns (euint64);
function confidentialBalanceOf(address account) external view returns (euint64);
function isOperator(address holder, address spender) external view returns (bool);
function setOperator(address operator, uint48 until) external;

function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
    external returns (euint64);
function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred);

function confidentialTransferFrom(address from, address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
    external returns (euint64);
function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred);
// ... plus confidentialTransferAndCall / confidentialTransferFromAndCall variants
```

Key semantics, verified in `ERC7984.sol`:

- **Operators, not allowances.** `setOperator(operator, until)` lets an
  operator move *any* amount on the holder's behalf until a timestamp.
  `confidentialTransferFrom` requires `isOperator(from, msg.sender)`.
  The holder is always their own operator (`holder == spender` is true).
- **Amounts are `euint64`.** Two call shapes exist for every transfer:
  1. `externalEuint64 + inputProof` — caller supplies a client-encrypted
     amount; the token calls `FHE.fromExternal` internally.
  2. bare `euint64` — the caller **must already be ACL-allowed** for that
     handle (`FHE.isAllowed(amount, msg.sender)` is required, otherwise
     `ERC7984UnauthorizedUseOfEncryptedAmount`).
- **Insufficient balance does NOT revert.** `_update` uses
  `FHESafeMath.tryDecrease`; on failure the transferred amount is
  `FHE.select(success, amount, 0)` — i.e. a silent **0 transfer**. The
  caller cannot compare the encrypted result onchain. Exception: a
  completely uninitialized (never-funded) balance **does** revert with
  `ERC7984ZeroBalance(from)`.
- **Balances are per-holder encrypted.** `confidentialBalanceOf` returns an
  opaque `euint64` handle; only ACL-allowed parties can user-decrypt it.

## cUSDTMock on Sepolia (verified values from the task brief)

- Wrapper (ERC-7984): `0x4E7B06D78965594eB5EF5414c357ca21E1554491`
- Underlying USDTMock (ERC-20): `0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`
- The wrapper address is a constructor/immutable config value in
  `DeepSignalRewards` (passed in by the deploy script), never hardcoded
  deep in logic. The Sepolia default lives only in `script/Deploy.s.sol`.

## Wrapper specifics (`ERC7984ERC20Wrapper`)

- `wrap(address to, uint256 amount)` — pulls underlying ERC-20 via
  `safeTransferFrom` (so a normal ERC-20 `approve` **is** needed for the
  *underlying* token only) and mints confidential tokens at `rate()`.
- `decimals()` is `min(underlyingDecimals, 6)`; if the underlying has more
  than 6 decimals, `rate() = 10 ** (underlyingDecimals - 6)` and amounts
  are scaled. USDTMock has 6 decimals, so `rate() == 1` on Sepolia.
- `unwrap(from, to, externalEuint64, proof)` is a two-step async flow
  (`UnwrapRequested` → `finalizeUnwrap` with a KMS decryption proof).
  The rewards vault never unwraps; players unwrap themselves if they want
  plain USDT back.
- `underlying()` returns the wrapped ERC-20 address.

## How DeepSignalRewards pays out

1. The vault is funded by the sponsor: sponsor wraps USDT → cUSDTMock,
   calls `token.setOperator(vaultAddress, until)`, then anyone calls
   `DeepSignalRewards.fundFromSponsor(encryptedAmount, inputProof)`, which
   does `token.confidentialTransferFrom(sponsor, vault, encryptedAmount,
   inputProof)`.
2. A claim pays `rewardPerClaim` whole tokens, converted with the token's
   **live** `decimals()` (`rewardPerClaim * 10**decimals()`), never a
   hardcoded 6 or 18.
3. The payout amount is public config, so the contract builds it with
   `FHE.asEuint64(uint64(amount))` (trivial encryption of a public value),
   `FHE.allowThis(amount)`, then
   `token.confidentialTransfer(to, amount)` (the bare-`euint64` overload).
   What stays confidential is every holder's balance — never the
   per-claim reward size.
4. **ACL subtlety (verified by a failing test, 2026-12-10):** the token
   contract performs FHE ops on the amount handle internally
   (`tryDecrease`/`select`/`add`), so the vault must also grant the token
   transient use of the handle — `FHE.allowTransient(amount,
   address(token))` — before calling `confidentialTransfer`. Without it
   the token call reverts with `ACLNotAllowed` and the claim lands in
   `Failed`. `allowThis` alone only covers the vault itself.
5. **Input-proof binding (verified by a failing test, 2026-12-10):**
   `FHE.fromExternal` binds the proof to `msg.sender` of the contract
   that calls it. When the token calls `fromExternal` inside
   `confidentialTransferFrom`, that caller is the **vault contract**, not
   the sponsor EOA — so the sponsor must encrypt the funding amount with
   `user = vaultAddress`, `target = tokenAddress`
   (`encryptUint64(amount, vaultAddress, tokenAddress)`). Encrypting with
   the sponsor as user fails input verification (`InvalidSigner`).
4. Failure handling: the transfer is wrapped in `try/catch`. A revert
   (e.g. vault never funded → `ERC7984ZeroBalance`) records the claim as
   `Failed`, preserving the entitlement; re-calling `claimMilestone`
   retries it. The silent-zero case (funded but underfunded vault) cannot
   be detected onchain — see the contract docs; the sponsor must monitor
   the token's `ConfidentialTransfer` events and keep the vault funded.

## Test mocks used

- `ERC7984ERC20WrapperMock` (+ `ERC20Mock` as underlying) from
  `dependencies/openzeppelin-confidential-contracts/contracts/mocks/token/`.
  In tests, `FhevmTest.dealConfidential(wrapper, user, amount)` funds a
  user with wrapped confidential tokens.
