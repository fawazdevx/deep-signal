// Match reads + the relayer finalizer.
// The game contract never reveals a result on its own: fleet validity, the
// starting player, and every attack hit/miss are computed encrypted onchain,
// marked publicly decryptable, and only become real when ANYONE calls the
// finalize*/reveal* callback with the KMS proof. This hook:
//   - polls getMatch / fleet status / pending attack (wagmi, 4s while live)
//   - derives the current PendingKind
//   - exposes `finalizePending()` which public-decrypts the pending handle
//     through the Relayer SDK and submits the matching callback transaction.
// Nothing is presented as verified until the callback transaction confirms.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { GAME_ABI } from "../contracts/generated";
import { addressesFor } from "../lib/network";
import { useFhe } from "../encryption/FheContext";
import { publicDecryptBool, publicDecryptUint8 } from "../encryption/fhe";
import { friendlyError } from "../lib/errors";
import type { Address, MatchState, PendingKind, TxPhase } from "../types/game";
import { useChainId } from "wagmi";

function toMatchState(raw: readonly unknown[] | undefined, matchId: bigint): MatchState | null {
  if (!raw) return null;
  const [p0, p1, ranked, cancelled, started, finished, winner, turn, starter, attacksUsed, hitsScored, sonarCharges] =
    raw as [Address, Address, boolean, boolean, boolean, boolean, Address, number, number, readonly number[], readonly number[], readonly number[]];
  return {
    matchId,
    player0: p0,
    player1: p1,
    ranked,
    cancelled,
    started,
    finished,
    winner,
    turn,
    starter,
    attacksUsed: [Number(attacksUsed[0]), Number(attacksUsed[1])],
    hitsScored: [Number(hitsScored[0]), Number(hitsScored[1])],
    sonarCharges: [Number(sonarCharges[0]), Number(sonarCharges[1])],
  };
}

export interface StakedInfo {
  staked: boolean;
  tier: number;
  entryBaseUnits: bigint;
  stakeSettled: boolean;
  stakePayoutPending: boolean;
}

export interface MatchData {
  match: MatchState | null;
  myIndex: number | null;
  oppIndex: number | null;
  isMyTurn: boolean;
  attackPending: boolean;
  pendingAttack: { attacker: Address; coord: number; handle: string } | null;
  fleetDeployed: [boolean, boolean];
  fleetValidated: [boolean, boolean];
  fleetValidationPending: [boolean, boolean];
  starterHandle: string | null;
  pendingKind: PendingKind;
  stakedInfo: StakedInfo | null;
  loading: boolean;
  refetch: () => void;
}

export function useMatch(matchId: bigint | null): MatchData {
  const chainId = useChainId();
  const { address } = useAccount();
  const game = addressesFor(chainId).game;
  const enabled = Boolean(matchId && game);
  const id = matchId ?? 0n;

  const matchQuery = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "getMatch",
    args: [id],
    query: { enabled, refetchInterval: 4000 },
  });
  const pendingQuery = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "pendingAttack",
    args: [id],
    query: { enabled, refetchInterval: 4000 },
  });
  const attackPendingQuery = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "isAttackPending",
    args: [id],
    query: { enabled, refetchInterval: 4000 },
  });
  const starterHandleQuery = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "getStarterHandle",
    args: [id],
    query: { enabled, refetchInterval: 4000 },
  });

  const fleet = (idx: 0 | 1, fn: "fleetDeployed" | "fleetValidated" | "fleetValidationPending") =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useReadContract({
      address: game ?? undefined,
      abi: GAME_ABI,
      functionName: fn,
      args: [id, idx],
      query: { enabled, refetchInterval: 4000 },
    });
  const fd0 = fleet(0, "fleetDeployed");
  const fd1 = fleet(1, "fleetDeployed");
  const fv0 = fleet(0, "fleetValidated");
  const fv1 = fleet(1, "fleetValidated");
  const fvp0 = fleet(0, "fleetValidationPending");
  const fvp1 = fleet(1, "fleetValidationPending");

  const match = useMemo(() => toMatchState(matchQuery.data as readonly unknown[] | undefined, id), [matchQuery.data, id]);
  const myIndex = useMemo(() => {
    if (!match || !address) return null;
    if (address.toLowerCase() === match.player0.toLowerCase()) return 0;
    if (address.toLowerCase() === match.player1.toLowerCase()) return 1;
    return null;
  }, [match, address]);

  const pendingAttack = useMemo(() => {
    const raw = pendingQuery.data as readonly [Address, number, string] | undefined;
    if (!raw || raw[2] === "0x0000000000000000000000000000000000000000000000000000000000000000") return null;
    return { attacker: raw[0], coord: Number(raw[1]), handle: raw[2] };
  }, [pendingQuery.data]);

  const attackPending = Boolean(attackPendingQuery.data);
  const starterHandle = (starterHandleQuery.data as string | undefined) ?? null;
  const starterPending =
    Boolean(match) && !match!.started && !match!.finished && Boolean(fv0.data) && Boolean(fv1.data) &&
    starterHandle !== null &&
    starterHandle !== "0x0000000000000000000000000000000000000000000000000000000000000000";

  const stakedQuery = useReadContract({
    address: game ?? undefined,
    abi: GAME_ABI,
    functionName: "getStakedSummary",
    args: [id],
    query: { enabled, refetchInterval: 4000 },
  });

  const stakedInfo = useMemo(() => {
    const raw = stakedQuery.data as readonly [boolean, number, bigint, boolean, boolean] | undefined;
    if (!raw) return null;
    return {
      staked: raw[0],
      tier: Number(raw[1]),
      entryBaseUnits: raw[2] as bigint,
      stakeSettled: raw[3],
      stakePayoutPending: raw[4],
    } satisfies StakedInfo;
  }, [stakedQuery.data]);

  const pendingKind: PendingKind = attackPending
    ? "attack"
    : starterPending
      ? "starter"
      : Boolean(fvp0.data) || Boolean(fvp1.data)
        ? "fleet-validation"
        : "none";

  return {
    match,
    myIndex,
    oppIndex: myIndex === null ? null : 1 - myIndex,
    isMyTurn: match !== null && myIndex !== null && match.started && !match.finished && match.turn === myIndex && !attackPending,
    attackPending,
    pendingAttack,
    fleetDeployed: [Boolean(fd0.data), Boolean(fd1.data)],
    fleetValidated: [Boolean(fv0.data), Boolean(fv1.data)],
    fleetValidationPending: [Boolean(fvp0.data), Boolean(fvp1.data)],
    starterHandle: starterPending ? starterHandle : null,
    pendingKind,
    stakedInfo,
    loading: matchQuery.isLoading,
    refetch: () => {
      void matchQuery.refetch();
      void pendingQuery.refetch();
      void attackPendingQuery.refetch();
      void starterHandleQuery.refetch();
      void fvp0.refetch();
      void fvp1.refetch();
    },
  };
}

export interface Finalizer {
  phase: TxPhase;
  message: string;
  lastTxHash: string | null;
  finalizePending: () => Promise<boolean>;
  autoFinalize: boolean;
  setAutoFinalize: (v: boolean) => void;
}

/**
 * Drives the relayer round-trip for whichever verification is pending.
 * When autoFinalize is on (default), a pending fleet validation / starter
 * draw / attack is public-decrypted and its callback submitted automatically
 * once — with a manual "Verify now" retry if it fails. The UI must never show
 * a result as final until the callback transaction confirms.
 */
export function useRelayerFinalizer(matchId: bigint | null, data: MatchData): Finalizer {
  const chainId = useChainId();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { sdk, ready } = useFhe();
  const game = addressesFor(chainId).game;
  const { writeContractAsync } = useWriteContract();
  const [phase, setPhase] = useState<TxPhase>("idle");
  const [message, setMessage] = useState("");
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [autoFinalize, setAutoFinalize] = useState(true);
  const attemptedRef = useRef<string>("");

  const finalizePending = useCallback(async (): Promise<boolean> => {
    if (!matchId || !game || !sdk || !ready || !publicClient || !address) return false;
    const kind = data.pendingKind;
    if (kind === "none") return true;
    const key = `${matchId}:${kind}:${data.pendingAttack?.handle ?? data.starterHandle ?? ""}`;
    if (attemptedRef.current === key && phase === "error") {
      // allow manual retry: fall through
    }
    attemptedRef.current = key;
    try {
      setPhase("verifying");
      setMessage("Asking the relayer to decrypt the confidential result…");
      if (kind === "attack" && data.pendingAttack) {
        const { value, proof } = await publicDecryptBool(sdk, data.pendingAttack.handle);
        setMessage(value ? "Relayer reports a HIT — submitting verification…" : "Relayer reports a MISS — submitting verification…");
        const hash = await writeContractAsync({
          address: game,
          abi: GAME_ABI,
          functionName: "revealAttack",
          args: [matchId, value, proof],
        });
        setLastTxHash(hash);
        await publicClient.waitForTransactionReceipt({ hash });
      } else if (kind === "starter" && data.starterHandle) {
        const { value, proof } = await publicDecryptUint8(sdk, data.starterHandle);
        setMessage("Starter draw decrypted — submitting verification…");
        const hash = await writeContractAsync({
          address: game,
          abi: GAME_ABI,
          functionName: "finalizeStarter",
          args: [matchId, value, proof],
        });
        setLastTxHash(hash);
        await publicClient.waitForTransactionReceipt({ hash });
      } else if (kind === "fleet-validation" && data.match) {
        // Finalize only MY OWN fleet validation. Before this fix the
        // finalizer looped both players, so both browsers raced to submit
        // the same finalize transactions — duplicate wallet popups, and
        // the loser's transaction reverted. A spectator (myIndex null)
        // using manual "Verify now" still finalizes both.
        const indexes = data.myIndex !== null ? [data.myIndex] as const : ([0, 1] as const);
        for (const idx of indexes) {
          if (!data.fleetValidationPending[idx]) continue;
          const player = idx === 0 ? data.match.player0 : data.match.player1;
          const handle = await publicClient.readContract({
            address: game,
            abi: GAME_ABI,
            functionName: "getFleetValidationHandle",
            args: [matchId, idx],
          });
          const { value, proof } = await publicDecryptBool(sdk, handle as string);
          setMessage(`Fleet ${idx === 0 ? "creator" : "opponent"} verification decrypted — submitting…`);
          const hash = await writeContractAsync({
            address: game,
            abi: GAME_ABI,
            functionName: "finalizeFleetValidation",
            args: [matchId, player, value, proof],
          });
          setLastTxHash(hash);
          await publicClient.waitForTransactionReceipt({ hash });
        }
      }
      setPhase("confirmed");
      setMessage("Verified onchain.");
      data.refetch();
      return true;
    } catch (e) {
      setPhase("error");
      // Never show the raw error (it can contain addresses/handles/RPC URLs).
      setMessage(friendlyError(e));
      return false;
    }
  }, [matchId, game, sdk, ready, publicClient, address, data, writeContractAsync, phase]);

  useEffect(() => {
    if (!autoFinalize || !ready || data.pendingKind === "none") return;
    // Auto-finalize only what THIS wallet is responsible for. Before this
    // fix every open browser (both players) auto-submitted the same
    // finalize/reveal transaction: two wallet popups for one job, the
    // loser's tx reverting, and the reveal looking slower than it is.
    // The other player can still finalize manually with "Verify now".
    const kind = data.pendingKind;
    const me = address?.toLowerCase();
    const responsible =
      kind === "attack"
        ? Boolean(data.pendingAttack && me && data.pendingAttack.attacker.toLowerCase() === me)
        : kind === "starter"
          ? Boolean(data.match && me && data.match.player0.toLowerCase() === me)
          : kind === "fleet-validation"
            ? data.myIndex !== null && Boolean(data.fleetValidationPending[data.myIndex])
            : false;
    if (!responsible) return;
    const key = `${matchId}:${data.pendingKind}:${data.pendingAttack?.handle ?? data.starterHandle ?? ""}`;
    if (attemptedRef.current === key) return;
    const t = setTimeout(() => void finalizePending(), 1200);
    return () => clearTimeout(t);
  }, [autoFinalize, ready, data.pendingKind, data.pendingAttack?.handle, data.starterHandle, matchId, finalizePending]);

  return { phase, message, lastTxHash, finalizePending, autoFinalize, setAutoFinalize };
}
