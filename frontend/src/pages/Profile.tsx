import { useAccount, useChainId, usePublicClient } from "wagmi";
import { useEffect, useState } from "react";
import { Button, DeploymentBanner, EmptyState, LoadingNote, PageHeader, Panel, Stat } from "../components/ui";
import { useLeaderboard, usePlayerStats, useRewards } from "../hooks/useStats";
import { MATCH_FINISHED_EVENT } from "../services/events";
import { addressesFor, deployBlockFor } from "../lib/network";
import { levelForXp, shortAddress } from "../types/game";
import { Link } from "react-router-dom";

interface RecentMatch {
  matchId: string;
  role: string;
  blockNumber: bigint;
}

export default function Profile() {
  const chainId = useChainId();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const game = addressesFor(chainId).game;
  const { stats, loading } = usePlayerStats(address);
  const { seasonId, entitledClaims, paidClaims } = useRewards(address);
  const { rows } = useLeaderboard(100);
  const [recent, setRecent] = useState<RecentMatch[]>([]);

  const rank = address ? rows.findIndex((r) => r.player.toLowerCase() === address.toLowerCase()) + 1 : 0;

  // Recent matches from MatchFinished events involving this wallet.
  useEffect(() => {
    let cancelled = false;
    if (!game || !publicClient || !address) { setRecent([]); return; }
    publicClient
      .getLogs({ address: game, event: MATCH_FINISHED_EVENT, fromBlock: deployBlockFor(chainId) })
      .then((logs) => {
        if (cancelled) return;
        const mine = logs
          .filter((l) => (l.args.winner as string | undefined)?.toLowerCase() === address.toLowerCase())
          .slice(-8)
          .reverse()
          .map((l) => ({ matchId: String(l.args.matchId ?? "?"), role: "winner", blockNumber: l.blockNumber }));
        setRecent(mine);
      })
      .catch(() => { if (!cancelled) setRecent([]); });
    return () => { cancelled = true; };
  }, [game, publicClient, address, chainId]);

  const xp = stats ? Number(stats.xp) : 0;
  const level = levelForXp(xp);

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Your Command" title="Player profile" lede={address ? address : "Connect your wallet to see your profile."} />
      {!game && <DeploymentBanner chainId={chainId} />}

      {!isConnected ? (
        <EmptyState title="Not connected" body="Connect a wallet to see your stats, rating history, achievements and recent matches." />
      ) : loading ? (
        <LoadingNote label="Loading profile…" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Rating" value={stats ? String(stats.rating) : "1000"} hint={rank > 0 ? `Leaderboard #${rank}` : "Unranked yet"} />
            <Stat label="Level" value={String(level.level)} hint={`${level.into} / ${level.next} XP`} />
            <Stat label="SIGNAL XP" value={String(xp)} />
            <Stat label="Win rate" value={stats && stats.games ? `${Math.round((stats.wins / stats.games) * 100)}%` : "—"} hint={stats ? `${stats.wins}W / ${stats.losses}L / ${stats.draws}D in ${stats.games} games` : ""} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Season achievements" subtitle={`Season ${seasonId !== undefined ? String(seasonId) : "—"}`}>
              <ul className="space-y-2 text-sm">
                <li className="flex justify-between rounded-lg bg-deep px-3 py-2"><span>Milestone claims entitled</span><strong>{entitledClaims !== undefined ? String(entitledClaims) : "—"}</strong></li>
                <li className="flex justify-between rounded-lg bg-deep px-3 py-2"><span>Milestone claims paid</span><strong>{paidClaims !== undefined ? String(paidClaims) : "—"}</strong></li>
                <li className="flex justify-between rounded-lg bg-deep px-3 py-2"><span>Games played</span><strong>{stats ? String(stats.games) : "0"}</strong></li>
                <li className="flex justify-between rounded-lg bg-deep px-3 py-2"><span>Current win streak</span><strong>—</strong></li>
              </ul>
              <p className="mt-3 text-xs text-muted">Win streaks and rating history are not stored onchain per match — they are derived from events, and this build shows the aggregate only. See the note in the README.</p>
              <Link to="/rewards" className="mt-4 inline-block text-sm font-semibold text-egyptian-bright hover:underline">Go to Rewards →</Link>
            </Panel>

            <Panel title="Recent matches" subtitle="Wins found in MatchFinished events. Full history needs an indexer — see README.">
              {recent.length === 0 ? (
                <EmptyState title="No finished matches found" body="Play a match to completion and it will appear here (wins only in this build — the contract emits the winner, not both players, in MatchFinished)." action={<Button variant="secondary" onClick={() => (window.location.href = "/lobby")}>Play now</Button>} />
              ) : (
                <ol className="space-y-2 text-sm">
                  {recent.map((r) => (
                    <li key={`${r.matchId}-${String(r.blockNumber)}`} className="flex items-center justify-between rounded-lg bg-deep px-3 py-2">
                      <span>Match #{r.matchId} — <strong className="text-mint">won</strong></span>
                      <Link to={`/match/${r.matchId}`} className="text-egyptian-bright hover:underline">View →</Link>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-xs text-muted">Wallet: {shortAddress(address)} · Network: {chainId === 11155111 ? "Sepolia" : chainId === 31337 ? "Local Anvil" : `Chain ${chainId}`}</p>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
