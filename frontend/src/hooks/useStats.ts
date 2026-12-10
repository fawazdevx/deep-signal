// Read-only contract views: player stats, leaderboard, rewards, match history
// (from contract events — the only onchain record of past matches).
import { useEffect, useMemo, useState } from "react";
import { useChainId, usePublicClient, useReadContract } from "wagmi";
import { GAME_ABI, REWARDS_ABI } from "../contracts/generated";
import { ATTACK_REVEALED_EVENT } from "../services/events";
import { addressesFor, deployBlockFor } from "../lib/network";
import type { Address, AttackEvent, PlayerStats } from "../types/game";

export function usePlayerStats(player: Address | undefined) {
  const chainId = useChainId();
  const game = addressesFor(chainId).game;
  const q = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "getPlayerStats",
    args: player ? [player] : undefined,
    query: { enabled: Boolean(game && player), refetchInterval: 15000 },
  });
  const stats: PlayerStats | null = useMemo(() => {
    const d = q.data as { wins: number; losses: number; draws: number; games: number; rating: number; xp: bigint } | undefined;
    return d ? { wins: Number(d.wins), losses: Number(d.losses), draws: Number(d.draws), games: Number(d.games), rating: Number(d.rating), xp: d.xp } : null;
  }, [q.data]);
  return { stats, loading: q.isLoading };
}

export function useLeaderboard(limit = 10) {
  const chainId = useChainId();
  const game = addressesFor(chainId).game;
  const q = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "getTopPlayers",
    args: [BigInt(limit)],
    query: { enabled: Boolean(game), refetchInterval: 30000 },
  });
  const rows = useMemo(() => {
    const d = q.data as [readonly Address[], readonly number[], readonly bigint[]] | undefined;
    if (!d) return [];
    return d[0].map((player, i) => ({ player, rating: Number(d[1][i]), xp: d[2][i] }));
  }, [q.data]);
  return { rows, loading: q.isLoading };
}

export function useRewards(player: Address | undefined) {
  const chainId = useChainId();
  const { rewards } = addressesFor(chainId);
  const season = useReadContract({
    address: rewards ?? undefined, abi: REWARDS_ABI, functionName: "seasonId",
    query: { enabled: Boolean(rewards), refetchInterval: 30000 },
  });
  const claimable = useReadContract({
    address: rewards ?? undefined, abi: REWARDS_ABI, functionName: "claimableMilestones",
    args: player ? [player] : undefined,
    query: { enabled: Boolean(rewards && player), refetchInterval: 15000 },
  });
  const claimAmount = useReadContract({
    address: rewards ?? undefined, abi: REWARDS_ABI, functionName: "claimAmountBaseUnits",
    query: { enabled: Boolean(rewards) },
  });
  const entitled = useReadContract({
    address: rewards ?? undefined, abi: REWARDS_ABI, functionName: "totalEntitledClaims",
    args: player ? [player] : undefined,
    query: { enabled: Boolean(rewards && player), refetchInterval: 15000 },
  });
  const paid = useReadContract({
    address: rewards ?? undefined, abi: REWARDS_ABI, functionName: "paidClaims",
    args: player ? [player] : undefined,
    query: { enabled: Boolean(rewards && player), refetchInterval: 15000 },
  });
  return {
    seasonId: season.data as bigint | undefined,
    claimable: (claimable.data as readonly boolean[] | undefined) ?? [false, false, false, false],
    claimAmountBaseUnits: claimAmount.data as bigint | undefined,
    entitledClaims: entitled.data as bigint | undefined,
    paidClaims: paid.data as bigint | undefined,
    loading: season.isLoading || claimable.isLoading,
  };
}

/** Verified attack history for a match, from AttackRevealed events. */
export function useAttackHistory(matchId: bigint | null) {
  const chainId = useChainId();
  const game = addressesFor(chainId).game;
  const publicClient = usePublicClient();
  const [events, setEvents] = useState<AttackEvent[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!game || !publicClient || !matchId) { setEvents([]); return; }
    // Poll getLogs on the same 4s cadence as useMatch. Before this fix the
    // logs were fetched ONCE on mount, so after a reveal confirmed the
    // board never marked the hit/miss, the explosion never burst and the
    // verdict banner never appeared until a full page reload.
    const fetchLogs = () => {
      if (!game || !publicClient || !matchId) return;
      setLoading(true);
      publicClient
        .getLogs({
          address: game,
          event: ATTACK_REVEALED_EVENT,
          args: { matchId },
          fromBlock: deployBlockFor(chainId),
        })
        .then((logs) => {
          if (cancelled) return;
          setEvents(
            logs.map((l) => ({
              attacker: (l.args.attacker as Address) ?? "0x0000000000000000000000000000000000000000",
              coord: Number(l.args.coord ?? 0),
              hit: Boolean(l.args.hit),
              txHash: l.transactionHash,
              blockNumber: l.blockNumber,
            })),
          );
        })
        .catch(() => { if (!cancelled) setEvents([]); })
        .finally(() => { if (!cancelled) setLoading(false); });
    };
    fetchLogs();
    const t = window.setInterval(fetchLogs, 4000);
    return () => { cancelled = true; window.clearInterval(t); };
  }, [game, publicClient, matchId, chainId]);
  return { events, loading };
}
