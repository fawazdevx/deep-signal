// Central error sanitizer — the ONLY place raw errors become UI text.
//
// Rule: the UI must never show raw error text. Raw errors from the wallet,
// viem, the Zama SDK, or the RPC can contain wallet addresses, encrypted
// handles, RPC URLs, SDK internals, and stack traces (e.g. "Account 0x… is
// entitled to decrypt encrypted values 0x… on contract 0x…"). Those go to
// console.error for debugging and never reach the screen.
//
// Every caller that catches an error should pass it through friendlyError()
// (which logs the raw error once) or, for text that is already a friendly
// message, through sanitizeErrorText() (pure, no logging — safe to call
// during render, e.g. inside TxStatus).

export const FRIENDLY_FALLBACK = "Something went wrong. Please try again.";

/** Messages this module itself produces (or that are already plain
 *  language). Passed through unchanged so the function is idempotent —
 *  calling it twice on the same error never degrades the message. */
const KNOWN_FRIENDLY = new Set([
  FRIENDLY_FALLBACK,
  "You rejected the transaction in your wallet.",
  "You rejected the request in your wallet.",
  "Insufficient funds for gas. Add Sepolia ETH to your wallet and try again.",
  "Insufficient funds for gas.",
  "Wrong network — switch to Sepolia or Local Anvil.",
  "The network is unreachable right now. Check your connection and try again.",
  "The request timed out. Please try again.",
  "We could not decrypt that result for your wallet. Please try again.",
  "Verification timed out. Nothing was recorded — please try again.",
  "Verification failed. Nothing was recorded — please try again.",
  "It is not your turn yet.",
  "That coordinate was already attacked.",
  "You have no SONAR charges left in this match.",
  "An attack is still being verified — wait for the result first.",
  "Your fleet is already deployed for this match.",
  "Your fleet has not been deployed yet.",
  "A fleet is still being verified — wait for the result first.",
  "This match does not exist on the connected network.",
  "You are not a player in this match.",
  "This match is already full.",
  "This match can no longer be joined.",
  "This match has already started.",
  "This match has already finished.",
  "This match was cancelled.",
  "That coordinate is outside the board.",
  "That row is outside the board.",
  "No attack is waiting to be revealed.",
  "No starter draw is waiting to be revealed.",
  "This move was rejected by the contract. Please check the match state and try again.",
  "You have already claimed this milestone.",
  "You do not have enough XP for this milestone yet.",
  "Bronze is for players rated under 1200. Your rating is too high for this tier.",
  "That tier does not exist yet — only Bronze is available.",
  "This is a staked match — join it with an entry, not the free join.",
  "Your entry for this match was already paid.",
  "There is no staked payout waiting for this match.",
  "Staked matches are not set up yet on this network.",
  "You need at least 3 cUSDT to enter a Bronze match. Get test cUSDT first.",
  "The season reward limit has been reached.",
  "Connect your wallet and wait for the FHE SDK to initialise.",
  "Transaction failed.",
  "Fleet deployment failed.",
  "Could not join this match.",
  "SONAR failed. Please try again.",
]);

function extractMessage(e: unknown): string {
  if (e instanceof Error) {
    // viem errors carry a shorter message without the nested cause chain;
    // prefer it when present, but classify on the full text too.
    const short = (e as Error & { shortMessage?: unknown }).shortMessage;
    const base = typeof short === "string" && short.length > 0 ? short : e.message;
    return base || e.message || FRIENDLY_FALLBACK;
  }
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    const m = (e as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return FRIENDLY_FALLBACK;
}

/** Does the text look like raw technical output that must never be shown? */
function looksRaw(m: string): boolean {
  return (
    /0x[0-9a-fA-F]{4,}/.test(m) || // addresses, handles, tx hashes, proofs
    /https?:\/\/\S+/.test(m) || // RPC / endpoint URLs
    /[0-9a-f]{32,}/i.test(m) || // bare hex handles / hashes
    /\n\s*at\s+\S/.test(m) || // stack traces
    /\b(viem|zama|fhevm|fhe|wagmi|ethers|rainbowkit|relayer-sdk)\b/i.test(m) ||
    /entitled to decrypt|decryptValues|userDecrypt|checkSignatures|fromExternal|inputProof/i.test(m) ||
    /execution reverted|revert(ed)?\s/i.test(m) ||
    /ContractFunctionRevertedError|TransactionExecutionError|RpcRequestError|HttpRequestError/i.test(m)
  );
}

/** Classify a raw message into plain language. Returns null when nothing
 *  matches — the caller then falls back to the generic message. */
function classify(m: string): string | null {
  // Contract errors (custom error names surface inside viem revert text).
  if (/NotYourTurn/i.test(m)) return "It is not your turn yet.";
  if (/AlreadyAttacked/i.test(m)) return "That coordinate was already attacked.";
  if (/NoSonarCharges/i.test(m)) return "You have no SONAR charges left in this match.";
  if (/AttackPending/i.test(m)) return "An attack is still being verified — wait for the result first.";
  if (/FleetAlreadyDeployed/i.test(m)) return "Your fleet is already deployed for this match.";
  if (/FleetNotDeployed/i.test(m)) return "Your fleet has not been deployed yet.";
  if (/FleetValidationPending/i.test(m)) return "A fleet is still being verified — wait for the result first.";
  if (/MatchNotFound/i.test(m)) return "This match does not exist on the connected network.";
  if (/NotAPlayer/i.test(m)) return "You are not a player in this match.";
  if (/MatchAlreadyJoined/i.test(m)) return "This match is already full.";
  if (/MatchNotJoinable/i.test(m)) return "This match can no longer be joined.";
  if (/MatchAlreadyStarted/i.test(m)) return "This match has already started.";
  if (/MatchAlreadyFinished/i.test(m)) return "This match has already finished.";
  if (/MatchAlreadyCancelled/i.test(m)) return "This match was cancelled.";
  if (/SelfMatch/i.test(m)) return "You cannot play against yourself.";
  if (/InvalidCoord/i.test(m)) return "That coordinate is outside the board.";
  if (/InvalidRow/i.test(m)) return "That row is outside the board.";
  if (/NoAttackPending/i.test(m)) return "No attack is waiting to be revealed.";
  if (/NoStarterPending/i.test(m)) return "No starter draw is waiting to be revealed.";
  if (/AlreadyClaimed/i.test(m)) return "You have already claimed this milestone.";
  if (/TierNotEligible/i.test(m)) return "Bronze is for players rated under 1200. Your rating is too high for this tier.";
  if (/InvalidTier/i.test(m)) return "That tier does not exist yet — only Bronze is available.";
  if (/MatchAlreadyStaked/i.test(m)) return "This is a staked match — join it with an entry, not the free join.";
  if (/EntryAlreadyPaid/i.test(m)) return "Your entry for this match was already paid.";
  if (/EntryNotPaid/i.test(m)) return "Your entry for this match has not been paid yet.";
  if (/NoStakedPayoutPending/i.test(m)) return "There is no staked payout waiting for this match.";
  if (/TokenNotSet/i.test(m)) return "Staked matches are not set up yet on this network.";
  if (/NotEligible/i.test(m)) return "You do not have enough XP for this milestone yet.";
  if (/SeasonCapExceeded/i.test(m)) return "The season reward limit has been reached.";
  if (/MilestoneOutOfRange|AmountOverflow|InvalidCap|InvalidPlayerIndex/i.test(m)) {
    return "This move was rejected by the contract. Please check the match state and try again.";
  }

  // Wallet / user action.
  if (/user rejected|user denied|rejected the request|request denied|user cancelled/i.test(m)) {
    return "You rejected the transaction in your wallet.";
  }
  if (/insufficient funds/i.test(m)) return "Insufficient funds for gas. Add Sepolia ETH to your wallet and try again.";

  // Network / chain.
  if (/wrong network|chain mismatch|unsupported chain|switch (to|network)|chain .* not (supported|available)|mismatched chain/i.test(m)) {
    return "Wrong network — switch to Sepolia or Local Anvil.";
  }
  if (/chain is not available|not available on (the )?free plan|upgrade to (a )?paid plan/i.test(m)) {
    return "The network is unreachable right now. Check your connection and try again.";
  }

  // Decryption / FHE — the exact class of error the screenshot leaked.
  if (/entitled to decrypt|decrypt|ACL|not permitted|permission/i.test(m)) {
    return "We could not decrypt that result for your wallet. Please try again.";
  }

  // Verification / relayer / timeouts.
  if (/timed out|timeout|timing out/i.test(m)) return "The request timed out. Please try again.";
  if (/verif(y|ication)|relayer|KMS|public-?decrypt/i.test(m)) {
    return "Verification timed out. Nothing was recorded — please try again.";
  }

  // RPC / connectivity.
  if (/RPC|fetch failed|network (error|request)|failed to fetch|connection|ECONN|ETIMEDOUT|rate limit|too many requests/i.test(m)) {
    return "The network is unreachable right now. Check your connection and try again.";
  }

  if (/execution reverted|reverted/i.test(m)) {
    return "This move was rejected by the contract. Please check the match state and try again.";
  }
  return null;
}

/**
 * Pure sanitizer: turn any error text into something safe to render.
 * Strips addresses/handles/URLs as a safety net, so even a message that
 * slips past classification can never leak a 0x… string to the UI.
 */
export function sanitizeErrorText(text: string): string {
  const raw = (text ?? "").trim();
  if (!raw) return FRIENDLY_FALLBACK;
  if (KNOWN_FRIENDLY.has(raw)) return raw;
  const classified = classify(raw);
  if (classified) return classified;
  if (looksRaw(raw)) return FRIENDLY_FALLBACK;
  // Short plain-language text with no leak is already friendly — keep it,
  // but strip anything that looks like an address/handle/URL just in case.
  const stripped = raw
    .replace(/0x[0-9a-fA-F]+/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!stripped || stripped.length < 3) return FRIENDLY_FALLBACK;
  if (looksRaw(stripped)) return FRIENDLY_FALLBACK;
  return stripped.length > 200 ? FRIENDLY_FALLBACK : stripped;
}

/**
 * Convert any caught error into a plain-language, actionable UI message.
 * The raw error is logged to console.error only — never returned.
 */
export function friendlyError(e: unknown): string {
  // Log the raw error for debugging; the UI only ever sees the return value.
  // eslint-disable-next-line no-console
  console.error("[DEEP SIGNAL] error:", e);
  return sanitizeErrorText(extractMessage(e));
}
