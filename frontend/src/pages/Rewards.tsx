import { useState } from "react";
import { useAccount, useChainId, useReadContract, useWalletClient } from "wagmi";
import { Button, DeploymentBanner, EmptyState, LoadingNote, PageHeader, Panel, Stat, TxStatus } from "../components/ui";
import { useGameActions } from "../hooks/useGameActions";
import { usePlayerStats, useRewards } from "../hooks/useStats";
import { useFhe } from "../encryption/FheContext";
import { useConfidentialBalance } from "@zama-fhe/react-sdk";
import { addressesFor } from "../lib/network";
import { REWARDS_ABI } from "../contracts/generated";
import { MILESTONES, levelForXp } from "../types/game";
import type { Address } from "../types/game";

export default function Rewards() {
  const chainId = useChainId();
  const { address, isConnected } = useAccount();
  const { stats } = usePlayerStats(address);
  const rewardsData = useRewards(address);
  const actions = useGameActions();
  const { sdk } = useFhe();
  const addrs = addressesFor(chainId);
  const [showBalance, setShowBalance] = useState(false);
  const [fundAmount, setFundAmount] = useState("50");
  // Sponsor funding panel renders only for the vault owner wallet.
  const ownerQuery = useReadContract({
    address: addrs.rewards ?? undefined,
    abi: REWARDS_ABI,
    functionName: "owner",
    query: { enabled: Boolean(addrs.rewards && address) },
  });
  const isVaultOwner =
    Boolean(address && ownerQuery.data) &&
    (ownerQuery.data as string).toLowerCase() === (address as string).toLowerCase();
  // ZamaProvider only mounts once a wallet client exists (main.tsx
  // ZamaRoot). useConfidentialBalance throws without it, so the hook
  // lives in a child component rendered only when the provider is up —
  // a disconnected visitor must see this page, not a crash screen.
  const { data: walletClient } = useWalletClient();

  const xp = stats ? Number(stats.xp) : 0;
  const level = levelForXp(xp);
  const nextMilestone = MILESTONES.find((m) => xp < m.xp);

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Play to Earn" title="Rewards" lede="SIGNAL XP from ranked matches unlocks confidential cUSDT claims. Testnet tokens only — never real money." />
      {!addrs.rewards && <DeploymentBanner chainId={chainId} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="SIGNAL XP" value={String(xp)} hint={isConnected ? "Ranked matches only" : "Connect to see yours"} />
        <Stat label="Level" value={String(level.level)} hint={`${level.into} / ${level.next} XP to next level`} />
        <Stat label="Season" value={rewardsData.seasonId !== undefined ? `#${String(rewardsData.seasonId)}` : "Not deployed"} />
        <Stat label="Claims paid" value={rewardsData.paidClaims !== undefined ? String(rewardsData.paidClaims) : "—"} hint={`of ${rewardsData.entitledClaims !== undefined ? String(rewardsData.entitledClaims) : "—"} entitled`} />
      </div>

      <Panel title="Level progress" subtitle="Every 100 XP is a level. Milestones unlock claims at 100 / 200 / 300 / 500 XP.">
        <div className="h-3 overflow-hidden rounded-full bg-deep" role="progressbar" aria-valuenow={level.into} aria-valuemin={0} aria-valuemax={100} aria-label="XP progress to next level">
          <div className="h-full rounded-full bg-gradient-to-r from-egyptian to-egyptian-bright" style={{ width: `${level.into}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {nextMilestone ? `${nextMilestone.xp - xp} XP to the next milestone (${nextMilestone.xp} XP → ${nextMilestone.claims} claim${nextMilestone.claims > 1 ? "s" : ""}).` : "All milestones reached this season."}
        </p>
      </Panel>

      <Panel tourId="rewards-milestones" title="Milestones" subtitle="One claim per milestone per season. A failed payout is never burned — claiming again retries it.">
        {rewardsData.loading ? (
          <LoadingNote label="Loading milestones…" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {MILESTONES.map((m, i) => {
              const reached = xp >= m.xp;
              const claimable = rewardsData.claimable[i];
              return (
                <div key={m.xp} className={`rounded-xl border p-4 ${claimable ? "border-mint/50 bg-mint/5" : "border-stone-light/15 bg-deep"}`}>
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">{m.xp} XP → {m.claims} claim{m.claims > 1 ? "s" : ""}</p>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${claimable ? "bg-mint/20 text-mint" : reached ? "bg-surface text-muted" : "bg-surface text-muted"}`}>
                      {claimable ? "Claimable" : reached ? "Claimed / paid" : "Locked"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {rewardsData.claimAmountBaseUnits !== undefined
                      ? `Pays ${String(rewardsData.claimAmountBaseUnits)} base units of cUSDT per claim.`
                      : "Payout is 1 whole cUSDT per claim (token decimals applied onchain)."}
                  </p>
                  {/* One primary action per screen (ISC-05): milestone claims
                      are secondary actions; the claimable card + badge carry
                      the emphasis instead of a fourth primary button. */}
                  <Button variant="secondary" className="mt-3" disabled={!claimable || !isConnected || !addrs.rewards}
                    onClick={() => void actions.claimMilestone(i)}>
                    {claimable ? "Claim milestone" : "Claim"}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4"><TxStatus phase={actions.phase} error={actions.error} /></div>
        {!isConnected && <p className="mt-3 text-sm text-muted">Connect your wallet to see your milestones.</p>}
      </Panel>

      <Panel title="Confidential cUSDT balance" subtitle="Decrypted by the owner only. Nobody else — not even this app's server — can read it.">
        {addrs.token ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Token: <code className="break-all text-ink">{addrs.token}</code> (Sepolia cUSDTMock, ERC-7984)
            </p>
            {showBalance ? (
              <p className="text-lg" role="status">
                {walletClient && sdk ? (
                  <ConfidentialBalanceValue token={addrs.token} account={address} />
                ) : (
                  "Connect your wallet to decrypt your balance."
                )}
              </p>
            ) : (
              <p className="text-lg text-muted">•••••• (hidden until you ask)</p>
            )}
            <Button variant="secondary" disabled={!isConnected || !sdk} onClick={() => setShowBalance((v) => !v)}>
              {showBalance ? "Hide balance" : "Reveal my balance"}
            </Button>
            <p className="text-xs text-muted">Decrypting asks your wallet to sign an EIP-712 permit. The signature authorises decryption for your eyes only.</p>
          </div>
        ) : (
          <EmptyState title="No cUSDT token configured" body="The Sepolia cUSDTMock address is recorded in deployments/sepolia.json. On a local chain it appears after the deploy script runs." />
        )}
      </Panel>

      {isVaultOwner && (
        <Panel title="Fund the rewards vault (owner only)" subtitle="Two wallet confirmations: a 1-hour operator approval for the vault, then the encrypted funding transfer. Your decrypted balance is checked first.">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-muted">
              Amount (whole cUSDT)
              <input
                className="mt-1 block w-32 rounded-lg border border-stone-light/20 bg-deep px-3 py-2 text-text"
                inputMode="numeric"
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </label>
            <Button
              variant="secondary"
              disabled={!sdk || !fundAmount}
              onClick={() => void actions.fundVault(Number(fundAmount))}
            >
              Fund vault
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted">Fund generously: a claim against an underfunded vault can record Paid while moving 0 tokens. Verify the first claim actually moves tokens.</p>
          <div className="mt-3"><TxStatus phase={actions.phase} error={actions.error} /></div>
        </Panel>
      )}

      <Panel title="How claims work" subtitle="No real money, ever — Sepolia is a test network.">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Earn XP only in ranked matches: win 25, loss 10, draw 13 per completed match.</li>
          <li>Milestones are per season. A new season re-opens all milestones.</li>
          <li>Each claim pays 1 whole cUSDTMock, converted to base units with the token's live decimals.</li>
          <li>If the vault is empty or a payout reverts, the claim is marked Failed — not burned — and claiming again retries it.</li>
          <li>Your balance stays confidential: claims arrive as encrypted ERC-7984 transfers.</li>
        </ul>
      </Panel>
    </div>
  );
}

/** Confidential cUSDT balance, decrypted for the owner only. Rendered
 *  only when a wallet client exists, because the react-sdk hook throws
 *  when ZamaProvider is not mounted (disconnected visitor). */
function ConfidentialBalanceValue({ token, account }: { token: Address; account?: Address }) {
  const balanceQuery = useConfidentialBalance({ address: token, account });
  if (balanceQuery.isLoading) return <>Decrypting your balance…</>;
  if (balanceQuery.isError) return <>Could not decrypt — the vault or token may not be funded yet, or decryption needs your wallet signature.</>;
  if (balanceQuery.data !== undefined) return <>{String(balanceQuery.data)} base units</>;
  return <>Balance unavailable.</>;
}
