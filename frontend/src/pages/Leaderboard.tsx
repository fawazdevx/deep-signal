import { useAccount, useChainId } from "wagmi";
import { Button, DeploymentBanner, EmptyState, LoadingNote, PageHeader, Panel, Stat } from "../components/ui";
import { useLeaderboard, usePlayerStats } from "../hooks/useStats";
import { addressesFor } from "../lib/network";
import { shortAddress } from "../types/game";

export default function Leaderboard() {
  const chainId = useChainId();
  const { address } = useAccount();
  const game = addressesFor(chainId).game;
  const { rows, loading } = useLeaderboard(10);
  const { stats } = usePlayerStats(address);

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Ranked" title="Leaderboard" lede="Top players by rating, from the game contract. Confidential balances are never shown here." />
      {!game && <DeploymentBanner chainId={chainId} />}

      {stats && address && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Your rating" value={String(stats.rating)} />
          <Stat label="Your XP" value={String(stats.xp)} />
          <Stat label="Win rate" value={stats.games ? `${Math.round((stats.wins / stats.games) * 100)}%` : "—"} hint={`${stats.wins}W / ${stats.losses}L / ${stats.draws}D`} />
          <Stat label="Games" value={String(stats.games)} />
        </div>
      )}

      <Panel tourId="leaderboard-board" title="Top players" subtitle="Ranked by onchain rating. Season filtering is not onchain yet — this is the all-time board.">
        {loading ? (
          <LoadingNote label="Loading leaderboard…" />
        ) : rows.length === 0 ? (
          <EmptyState title="No players yet" body={game ? "Nobody has played a match on this network yet. Create a match and be the first on the board." : "The game contract is not deployed on this network yet, so there is no leaderboard to show."} action={<Button variant="secondary" onClick={() => (window.location.href = "/lobby")}>Go to lobby</Button>} />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-light/20 text-left text-xs uppercase tracking-wider text-muted">
                <th scope="col" className="w-12 px-2 py-2 font-semibold">Rank</th>
                <th scope="col" className="px-2 py-2 font-semibold">Player</th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">Rating</th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">XP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const isYou = address && r.player.toLowerCase() === address.toLowerCase();
                return (
                  <tr key={r.player} className={`${i % 2 === 1 ? "bg-deep/60" : ""} ${isYou ? "bg-egyptian/15 text-egyptian-bright" : ""}`}>
                    <td className="px-2 py-3 font-display text-base font-bold text-muted">#{i + 1}</td>
                    <td className="min-w-0 px-2 py-3 font-mono">{isYou ? "You" : shortAddress(r.player)} <span className="text-muted">{isYou ? `(${shortAddress(r.player)})` : ""}</span></td>
                    <td className="px-2 py-3 text-right"><strong>{r.rating}</strong></td>
                    <td className="px-2 py-3 text-right"><strong>{String(r.xp)}</strong></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
