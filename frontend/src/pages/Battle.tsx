// Battle Arena: own-fleet board + enemy-waters board, attack flow, SONAR,
// verified-only history, and the results view. Nothing here is shown as fact
// until the contract has verified it (AttackRevealed events / match state).
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { Board, cellsFromAttacks, cellsFromCoords } from "../components/Board";
import { SonarPanel } from "../components/Sonar";
import { Button, DeploymentBanner, EmptyState, LoadingNote, PageHeader, Panel, Stat, TxStatus } from "../components/ui";
import { useGameActions } from "../hooks/useGameActions";
import { useMatch, useRelayerFinalizer } from "../hooks/useMatch";
import { useAttackHistory, usePlayerStats } from "../hooks/useStats";
import { useFleetStore } from "../game/FleetContext";
import { useFhe } from "../encryption/FheContext";
import { userDecryptMany, userDecryptUint } from "../encryption/fhe";
import { addressesFor, BRONZE_MAX_RATING, BRONZE_PLATFORM_WHOLE, BRONZE_POT_WHOLE, BRONZE_WINNER_WHOLE } from "../lib/network";
import { friendlyError, sanitizeErrorText } from "../lib/errors";
import { GAME_ABI } from "../contracts/generated";
import { coordLabel, shortAddress, xpForOutcome, type Address } from "../types/game";

/** Step-by-step attack progress. The real wait is three separate hops
 *  (fire tx → relayer/KMS public-decrypt → reveal tx), so one spinner
 *  for 30–60s feels frozen. Each step lights up as its hop runs, with
 *  elapsed time so the player can see progress is happening. */
function AttackProgress({
  coord, elapsedSec, attackPending, verifying, finalizerConfirmed, revealed, resultHit,
}: {
  coord: number; elapsedSec: number; attackPending: boolean; verifying: boolean;
  finalizerConfirmed: boolean; revealed: boolean; resultHit: boolean | null;
}) {
  const steps: { label: string; detail: string; state: "done" | "current" | "todo" }[] = [
    {
      label: "Fired — transaction submitted",
      detail: "Your shot is onchain.",
      state: "done",
    },
    {
      label: "Relayer decrypting the confidential result",
      detail: "The relayer asks the KMS to decrypt the hit/miss — only the result is revealed, never the fleet.",
      state: revealed || verifying || finalizerConfirmed ? "done" : attackPending ? "current" : "current",
    },
    {
      label: "Verifying onchain",
      detail: "The reveal transaction proves the result to the contract.",
      state: revealed || finalizerConfirmed ? "done" : verifying ? "current" : "todo",
    },
    {
      label: "Result revealed",
      detail: revealed
        ? resultHit === true ? "HIT — you found an enemy ship." : resultHit === false ? "MISS — no ship on that cell." : "The verified result is on the board."
        : "Appears on the board once the reveal confirms.",
      state: revealed ? "done" : finalizerConfirmed ? "current" : "todo",
    },
  ];
  return (
    <div role="status" aria-live="polite" className="mt-4 rounded-xl border border-egyptian-bright/30 bg-egyptian/5 px-4 py-3">
      <p className="text-sm font-semibold">
        Attack on {coordLabel(coord)} {revealed ? "— result revealed" : "in progress"}{" "}
        <span className="font-normal text-muted">· {elapsedSec}s elapsed{revealed ? "" : " · usually 30–60s on Sepolia"}</span>
      </p>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start gap-2 text-sm">
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
              s.state === "done" ? "bg-mint/20 text-mint"
              : s.state === "current" ? "bg-egyptian/30 text-egyptian-bright"
              : "bg-deep text-muted"}`}>
              {s.state === "done" ? "✓" : i + 1}
            </span>
            <span>
              <span className={s.state === "todo" ? "text-muted" : "text-ink"}>{s.label}</span>
              <span className="block text-xs text-muted">{s.detail}</span>
            </span>
            {s.state === "current" && (
              <span className="relative ml-auto mt-1.5 flex h-2.5 w-2.5 shrink-0" aria-hidden>
                <span className="ping-ring absolute inline-flex h-full w-full rounded-full bg-egyptian-bright" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-egyptian-bright" />
              </span>
            )}
          </li>
        ))}
      </ol>
      {/* Honest long wait: the "usually 30–60s" note goes stale fast on a
          slow relayer day, and a stuck-looking timer with no words reads as
          broken. After 60s say so, and reassure: the shot is onchain. */}
      {elapsedSec >= 60 && !revealed && (
        <p className="mt-3 text-xs text-muted">
          Taking longer than usual — the Sepolia relayer is slow right now. Your shot is onchain and safe; the result will appear here once the reveal confirms. You can also press “Verify now” in the banner above.
        </p>
      )}
    </div>
  );
}

/** Verdict banner — shown ONLY once the contract has verified the
 *  attack (AttackRevealed event). A hit means that ship is destroyed
 *  (1 cell = 1 ship); a miss means no ship was there. */
function VerdictBanner({
  explosion, coord, hitsSunk,
}: {
  explosion: { coord: number; hit: boolean; winning: boolean };
  coord: number;
  hitsSunk: number;
}) {
  if (explosion.hit) {
    return (
      <div role="status" aria-live="polite" className="mt-4 rounded-xl border border-scarlet/60 bg-scarlet/15 px-4 py-3">
        <p className="font-display text-lg font-bold tracking-wide text-scarlet-bright">
          SHIP DESTROYED{explosion.winning ? " — that's all 3 enemy ships!" : ""}
        </p>
        <p className="mt-1 text-sm text-ink">
          {explosion.winning
            ? "You sank the last enemy ship. Match won."
            : `Direct hit on ${coordLabel(coord)} — one enemy ship down. ${hitsSunk} of 3 sunk.`}
        </p>
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" className="mt-4 rounded-xl border border-stone-light/40 bg-deep px-4 py-3">
      <p className="font-display text-lg font-bold tracking-wide text-stone-light">MISS — no ship there</p>
      <p className="mt-1 text-sm text-muted">
        Your missile hit open water at {coordLabel(coord)}. The sea keeps its secrets.
      </p>
    </div>
  );
}

/** Cross-frame missile: flies from the attacker's own board to the target
 *  cell on the enemy board, across the shared battlefield frame. Positions
 *  are measured live from the DOM (target cell + own board centres,
 *  relative to the frame), so it works in both layouts — side-by-side on
 *  desktop, stacked on mobile — and in 2D and 3D, since the flight happens
 *  in screen space outside the tilted grids. Animated with the Web
 *  Animations API so the arc is a real start→end path, not a CSS guess. */
interface MissilePath {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function measureMissilePath(frame: HTMLDivElement | null, coord: number): MissilePath | null {
  if (!frame) return null;
  const cell = frame.querySelector(`[data-board="enemy"] [data-coord="${coord}"]`);
  const own = frame.querySelector('[data-board="own"]');
  if (!cell || !own) return null;
  const fr = frame.getBoundingClientRect();
  const cr = cell.getBoundingClientRect();
  const or = own.getBoundingClientRect();
  return {
    x0: or.left - fr.left + or.width / 2,
    y0: or.top - fr.top + or.height / 2,
    x1: cr.left - fr.left + cr.width / 2,
    y1: cr.top - fr.top + cr.height / 2,
  };
}

function CrossMissile({ path, onDone }: { path: MissilePath; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Reduced motion: no flight — the static verdict banner in Battle.tsx
    // is the only result feedback (same rule as the CSS animations).
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDone();
      return;
    }
    const dx = path.x1 - path.x0;
    const dy = path.y1 - path.y0;
    const peak = 140;
    const FLIGHT_MS = 1600;
    // The missile body is drawn nose-up, so its rotation must track the
    // velocity vector: climbing at launch, level at the apex, diving
    // nose-first into the target. angleFor converts a velocity (vx, vy)
    // to degrees clockwise from straight up (0 = up, 90 = right,
    // 180 = down), which works for side-by-side and stacked layouts.
    const angleFor = (vx: number, vy: number) => (Math.atan2(vx, -vy) * 180) / Math.PI;
    const aLaunch = angleFor(dx / 2, dy / 2 - peak);
    const aApex = angleFor(dx, 0);
    const aDive = angleFor(dx / 2, dy / 2 + peak);
    const flightFrames: Keyframe[] = [
      { transform: `translate(-50%, -50%) rotate(${aLaunch}deg)`, opacity: 0, offset: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.35 - peak * 0.9}px)) rotate(${aLaunch + (aApex - aLaunch) * 0.6}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(calc(-50% + ${dx * 0.6}px), calc(-50% + ${dy * 0.6 - peak}px)) rotate(${aApex}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${aDive}deg)`, opacity: 1, offset: 0.9 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${aDive}deg)`, opacity: 0, offset: 1 },
    ];
    const anims: Animation[] = [];
    const body = el.querySelector(".cross-missile-body");
    if (body) {
      anims.push(body.animate(flightFrames, { duration: FLIGHT_MS, easing: "cubic-bezier(0.35, 0.1, 0.3, 1)", fill: "forwards" }));
    }
    // Smoke trail: puffs follow the same arc, delayed so they lag behind
    // the missile, expanding and fading as they go — a visible trail
    // across the frame instead of a single streak.
    el.querySelectorAll(".missile-puff").forEach((puff, i) => {
      anims.push(
        puff.animate(
          [
            { transform: "translate(-50%, -50%) scale(0.5)", opacity: 0.55, offset: 0 },
            { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - peak}px)) scale(1.1)`, opacity: 0.4, offset: 0.55 },
            { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.9)`, opacity: 0, offset: 1 },
          ],
          { duration: FLIGHT_MS, delay: i * 120, easing: "cubic-bezier(0.35, 0.1, 0.3, 1)", fill: "forwards" },
        ),
      );
    });
    const done = window.setTimeout(onDone, FLIGHT_MS + 800);
    return () => {
      window.clearTimeout(done);
      anims.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return (
    <div ref={ref} aria-hidden className="cross-missile" style={{ left: path.x0, top: path.y0 }}>
      <span className="launch-flash" />
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className="missile-puff" />
      ))}
      <span className="cross-missile-body">
        <span className="missile-smoke" />
        <span className="missile-body">
          <span className="missile-flame" />
        </span>
        <span className="missile-impact" />
      </span>
    </div>
  );
}

export default function Battle() {
  const { id } = useParams();
  const matchId = id ? BigInt(id) : null;
  const navigate = useNavigate();
  const chainId = useChainId();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { sdk } = useFhe();
  const data = useMatch(matchId);
  const finalizer = useRelayerFinalizer(matchId, data);
  const actions = useGameActions();
  const fleetStore = useFleetStore();
  const { events: attacks, loading: attacksLoading } = useAttackHistory(matchId);
  const game = addressesFor(chainId).game;

  const [selected, setSelected] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sonarScanning, setSonarScanning] = useState(false);
  const [sonarResult, setSonarResult] = useState<{ row: number; count: number } | null>(null);
  const [sonarError, setSonarError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  // Every useState/useEffect/useMemo in this component must live above the
  // early returns below ("Loading match…", "Match not found"). This one used
  // to sit after them, so the first render (loading) ran one fewer hook
  // than the second (match loaded) and React threw "Rendered more hooks
  // than during the previous render" — the blank-blue crash on join.
  const [approved, setApproved] = useState(false);
  // Attack feedback: the cell being fired on, when the shot was fired, and
  // the row being sonar-scanned — drives the missile animation, the sonar
  // ripple, the step-by-step progress, and the elapsed timer.
  const [firedCoord, setFiredCoord] = useState<number | null>(null);
  const [firedAt, setFiredAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  // Verified explosion + verdict: set ONLY when the fired attack appears
  // in verified history (AttackRevealed). Never from the missile flight
  // alone — the UI must never show a hit/miss before the contract does.
  const [explosion, setExplosion] = useState<{ coord: number; hit: boolean; winning: boolean } | null>(null);
  const explosionKeyRef = useRef<string | null>(null);
  const [sonarPingRow, setSonarPingRow] = useState<number | null>(null);
  // 2D / 3D board view, default 3D, remembered per browser.
  const [boardMode, setBoardMode] = useState<"2d" | "3d">(() =>
    window.localStorage.getItem("deep-signal-board-mode") === "2d" ? "2d" : "3d",
  );
  const [fleetRestoring, setFleetRestoring] = useState(false);
  const fleetRestoreAttemptedRef = useRef<string | null>(null);
  // Shared battlefield frame + cross-frame missile flight path.
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [missilePath, setMissilePath] = useState<MissilePath | null>(null);
  // Lock-on: coord being targeted while the attack tx is signed (reticle on
  // the enemy cell). Frame shake: brief jolt when the missile impacts.
  const [targetingCoord, setTargetingCoord] = useState<number | null>(null);
  const [frameShake, setFrameShake] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const prevAttackPendingRef = useRef(false);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const match = data.match;
  const myIdx = data.myIndex;
  const oppIdx = data.oppIndex;
  const myFleet = matchId ? fleetStore.getFleet(String(matchId)) : null;
  const { stats: myStats } = usePlayerStats(address);

  // Clear the in-memory fleet when the match finishes.
  useEffect(() => {
    if (match?.finished && matchId) fleetStore.clearFleet(String(matchId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match?.finished, matchId]);

  // Own fleet on refresh: the fleet lives onchain only as encrypted
  // handles, so after a reload "Your waters" would be empty. If this
  // player deployed but has no in-memory fleet, re-decrypt their own
  // handles (ACL: only the owner can) and restore them into the store.
  // On any failure we silently keep the existing tip text — never a raw
  // SDK error in the UI (raw error goes to console via friendlyError).
  useEffect(() => {
    if (!matchId || !game || !sdk || !publicClient || myIdx === null) return;
    if (myFleet || !data.fleetDeployed[myIdx] || match?.finished) return;
    const key = `${matchId}:${myIdx}`;
    if (fleetRestoreAttemptedRef.current === key) return;
    fleetRestoreAttemptedRef.current = key;
    let cancelled = false;
    setFleetRestoring(true);
    (async () => {
      try {
        const handles = (await publicClient.readContract({
          address: game, abi: GAME_ABI, functionName: "getFleet", args: [matchId, myIdx],
        })) as readonly string[];
        const coords = await userDecryptMany(sdk, [...handles] as string[], game);
        const valid =
          coords.length === 3 &&
          coords.every((c) => Number.isInteger(c) && c >= 0 && c < 25) &&
          new Set(coords).size === 3;
        if (!cancelled && valid) fleetStore.setFleet(String(matchId), coords);
      } catch (e) {
        // Deliberately silent in the UI; log the raw error for debugging.
        friendlyError(e);
      } finally {
        if (!cancelled) setFleetRestoring(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, game, sdk, publicClient, myIdx, myFleet, data.fleetDeployed, match?.finished]);

  // Elapsed timer for the in-flight attack.
  useEffect(() => {
    if (firedCoord === null || firedAt === null) return;
    setElapsedSec(0);
    const t = window.setInterval(() => setElapsedSec(Math.floor((Date.now() - firedAt) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [firedCoord, firedAt]);

  // Fast lane while a shot verifies: the baseline match poll is 4s, which
  // adds up to 4s before the relayer decrypt even starts and up to 4s
  // before the turn flips after the reveal. While our shot is in flight,
  // refetch every 1.5s. The relayer itself is the long pole — this only
  // removes our own dead time around it.
  const firedRevealed = firedCoord !== null && attacks.some(
    (a) => a.coord === firedCoord && address && a.attacker.toLowerCase() === address.toLowerCase(),
  );
  useEffect(() => {
    if (firedCoord === null || firedRevealed) return;
    const t = window.setInterval(() => data.refetch(), 1500);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firedCoord, firedRevealed]);

  // Impact jolt: shake the whole battlefield frame as the missile lands
  // (~1.35s into the 1.6s flight), before the long verification wait.
  useEffect(() => {
    if (!missilePath) return;
    const on = window.setTimeout(() => setFrameShake(true), 1350);
    const off = window.setTimeout(() => setFrameShake(false), 1850);
    return () => { window.clearTimeout(on); window.clearTimeout(off); };
  }, [missilePath]);

  // Reset the stuck "computing" phase once the attack result is known:
  // either the verified attack lands in history, or the pending flag
  // clears. Keep the progress display, explosion and verdict up for a
  // few seconds after the reveal so the player sees the final step,
  // then clear them. The clear timer is created once per verified
  // attack (ref-guarded): the 4s history polling re-runs this effect
  // and must not restart the 6s window.
  const clearTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const wasPending = prevAttackPendingRef.current;
    prevAttackPendingRef.current = data.attackPending;
    if (firedCoord === null) return;
    const revealedAttack = attacks.find(
      (a) => a.coord === firedCoord && address && a.attacker.toLowerCase() === address.toLowerCase(),
    );
    const revealed = Boolean(revealedAttack);
    if (revealed || (wasPending && !data.attackPending)) {
      actionsRef.current.resetPhase();
    }
    if (!revealed || !revealedAttack) return;
    const key = `${firedCoord}:${revealedAttack.txHash}`;
    if (explosionKeyRef.current !== key) {
      explosionKeyRef.current = key;
      const myHitCount = attacks.filter(
        (a) => a.hit && address && a.attacker.toLowerCase() === address.toLowerCase(),
      ).length;
      setExplosion({
        coord: firedCoord,
        hit: revealedAttack.hit,
        winning: revealedAttack.hit && myHitCount >= 3,
      });
    }
    if (clearTimerRef.current === null) {
      clearTimerRef.current = window.setTimeout(() => {
        clearTimerRef.current = null;
        setFiredCoord(null);
        setFiredAt(null);
        setExplosion(null);
        explosionKeyRef.current = null;
        actionsRef.current.resetPhase();
      }, 6000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firedCoord, data.attackPending, attacks, address]);

  const myAttacks = useMemo(
    () => attacks.filter((a) => address && a.attacker.toLowerCase() === address.toLowerCase()),
    [attacks, address],
  );
  const oppAttacks = useMemo(
    () => attacks.filter((a) => !address || a.attacker.toLowerCase() !== address.toLowerCase()),
    [attacks, address],
  );
  const attackedByMe = useMemo(() => new Set(myAttacks.map((a) => a.coord)), [myAttacks]);

  const ownCells = useMemo(() => {
    const base = myFleet ? cellsFromCoords(myFleet, "ship") : {};
    const overlay = cellsFromAttacks(oppAttacks.map((a) => ({ coord: a.coord, hit: a.hit })));
    return { ...base, ...overlay };
  }, [myFleet, oppAttacks]);

  const enemyCells = useMemo(() => cellsFromAttacks(myAttacks.map((a) => ({ coord: a.coord, hit: a.hit }))), [myAttacks]);

  if (!matchId) return <EmptyState title="Invalid match" body="No match ID was given." action={<Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>} />;
  if (data.loading) return <LoadingNote label="Loading match…" />;
  if (!match) {
    return (
      <div className="page-stack">
        {!game && <DeploymentBanner chainId={chainId} />}
        <EmptyState title="Match not found" body="This match ID does not exist on the connected network. Check the ID, or switch networks — Sepolia matches and local Anvil matches live on different chains." action={<Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>} />
      </div>
    );
  }

  const isPlayer = myIdx !== null;
  const isOpen = !match.started && !match.finished && !match.cancelled && match.player1 === "0x0000000000000000000000000000000000000000";
  const myTurn = data.isMyTurn;
  const turnLabel = match.finished
    ? "Match finished"
    : !match.started
      ? "Not started yet"
      : data.attackPending
        ? "Verifying attack…"
        : match.turn === myIdx
          ? "Your turn"
          : "Opponent's turn";

  const attackDisabledReason = !isPlayer
    ? "You are spectating — only the two players can attack."
    : !match.started
      ? "The match has not started — both fleets must validate first."
      : match.finished
        ? "The match is finished."
        : data.attackPending
          ? "An attack is being verified. Wait for the result before attacking again."
          : !myTurn
            ? "It is your opponent's turn."
            : selected === null
              ? "Select a cell on enemy waters."
              : null;

  const doAttack = async () => {
    if (selected === null || !matchId) return;
    const coord = selected;
    setConfirming(false);
    setSelected(null);
    // Lock-on reticle on the target cell while the wallet popup is open —
    // the signing wait becomes part of the firing sequence, not dead time.
    setTargetingCoord(coord);
    const hash = await actions.attack(matchId, coord);
    setTargetingCoord(null);
    if (!hash) return;
    // Missile flies only once the shot is actually submitted. Before this
    // fix it started on the confirm click, while the wallet popup was
    // still open — the 1s flight finished before the user ever saw it.
    setFiredCoord(coord);
    setFiredAt(Date.now());
    // Cross-frame flight: from the centre of your own board to the target
    // cell on the enemy board, measured live from the DOM.
    setMissilePath(measureMissilePath(frameRef.current, coord));
    // Notice the pending state fast so the relayer decrypt starts as soon
    // as the attack tx mines, instead of up to one 4s poll later.
    data.refetch();
  };

  const doSonar = async (row: number) => {
    if (!matchId || !game || !sdk || myIdx === null) return;
    setSonarError(null);
    setSonarScanning(true);
    setSonarPingRow(row);
    try {
      const hash = await actions.useSonar(matchId, row);
      if (!hash || !publicClient) { setSonarScanning(false); return; }
      await publicClient.waitForTransactionReceipt({ hash: hash as `0x${string}` });
      // The encrypted count is ACL-allowed to the requester only.
      const handle = await publicClient.readContract({
        address: game, abi: GAME_ABI,
        functionName: "getSonarCount", args: [matchId, myIdx],
      });
      const count = await userDecryptUint(sdk, handle as string, game);
      setSonarResult({ row, count });
    } catch (e) {
      // Raw SDK errors can contain addresses/handles — never render them.
      setSonarError(friendlyError(e));
    } finally {
      setSonarScanning(false);
      window.setTimeout(() => setSonarPingRow(null), 4500);
    }
  };

  const join = async () => {
    if (!matchId) return;
    setJoinError(null);
    const hash = data.stakedInfo?.staked
      ? await actions.joinStakedMatch(matchId)
      : await actions.joinMatch(matchId);
    if (!hash) setJoinError(actions.error ? sanitizeErrorText(actions.error) : "Could not join this match.");
  };

  const approveEntry = async () => {
    const h = await actions.approveGameOperator();
    if (h) setApproved(true);
  };

  const retryStakedPayout = async () => {
    if (!matchId) return;
    await actions.claimStakedPayout(matchId);
  };

  const outcome: "win" | "loss" | "draw" | null = match.finished
    ? match.winner === "0x0000000000000000000000000000000000000000"
      ? "draw"
      : address && match.winner.toLowerCase() === address.toLowerCase()
        ? "win"
        : "loss"
    : null;

  const attacksUsed = match.attacksUsed[0] + match.attacksUsed[1];
  const myHits = myIdx !== null ? match.hitsScored[myIdx] : 0;
  const oppHits = oppIdx !== null ? match.hitsScored[oppIdx] : 0;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Battle Arena · ${match.ranked ? "Ranked" : "Practice"}`}
        title={`Match #${id}`}
        lede={`${match.player0 ? shortAddress(match.player0) : "—"} vs ${match.player1 && match.player1 !== "0x0000000000000000000000000000000000000000" ? shortAddress(match.player1) : "waiting for opponent"}`}
        actions={
          <span className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${match.finished ? "border-mint/50 text-mint" : myTurn ? "border-egyptian-bright/60 bg-egyptian/10 text-egyptian-bright" : "border-stone-light/30 text-muted"}`} role="status">
            {turnLabel}
          </span>
        }
      />

      {!game && <DeploymentBanner chainId={chainId} />}

      {/* Staked tier badge + pot */}
      {data.stakedInfo?.staked && (
        <div role="status" className="panel-status rounded-xl px-4 py-3 text-sm">
          <strong>Bronze staked match</strong>{" "}
          <span className="text-muted">
            Pot {BRONZE_POT_WHOLE} cUSDT · Winner {BRONZE_WINNER_WHOLE} (80%) · Platform {BRONZE_PLATFORM_WHOLE} (20%) ·
            Draw refunds both entries · Rating under {BRONZE_MAX_RATING}
          </span>
          {data.stakedInfo.stakePayoutPending && match.finished && (
            <span className="ml-2">
              <span className="text-danger">A staked payout is still waiting.</span>{" "}
              <button type="button" className="font-semibold text-egyptian-bright underline" onClick={() => void retryStakedPayout()}>Retry payout</button>
            </span>
          )}
        </div>
      )}

      {/* Pending verification banner */}
      {data.pendingKind !== "none" && !match.finished && (
        <div role="status" className="panel-status rounded-xl px-4 py-3 text-sm">
          <strong>
            {data.pendingKind === "attack" ? "Attack pending verification…" : data.pendingKind === "starter" ? "Starter draw pending…" : "Fleet validation pending…"}
          </strong>{" "}
          The relayer is publicly decrypting the confidential result. Nothing is final until the verification transaction confirms.
          {finalizer.phase === "verifying" && <span className="ml-2 text-muted">{finalizer.message}</span>}
          {/* Verify now is always available while a verification is pending,
              not only after an error: the Sepolia relayer can stall, and the
              player should always be able to nudge it. */}
          <span className="ml-2">
            {finalizer.phase === "error" && <span className="text-danger">{finalizer.message}</span>}{" "}
            <button type="button" className="font-semibold text-egyptian-bright underline" onClick={() => void finalizer.finalizePending()}>Verify now</button>
          </span>
          <label className="ml-3 inline-flex items-center gap-1 text-xs text-muted">
            <input type="checkbox" checked={finalizer.autoFinalize} onChange={(e) => finalizer.setAutoFinalize(e.target.checked)} /> auto-verify
          </label>
        </div>
      )}

      {/* Join / deploy states */}
      {isOpen && !isPlayer && (
        <Panel tone="feature" title="This match is waiting for an opponent">
          <p className="text-sm text-muted">The creator is waiting. Joining makes you player 1 — you will then deploy your fleet.</p>
          {data.stakedInfo?.staked && (
            <p className="mt-2 text-sm text-muted">
              Bronze staked match: joining costs a 3 cUSDT entry (encrypted, held in escrow).
              Winner takes {BRONZE_WINNER_WHOLE} cUSDT, platform {BRONZE_PLATFORM_WHOLE} cUSDT; a draw refunds both entries.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <Button disabled={!address || (data.stakedInfo?.staked && !approved)} onClick={join}>Join match</Button>
            <Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>
          </div>
          {data.stakedInfo?.staked && (
            <div className="mt-3">
              <Button variant="secondary" disabled={!address || approved} onClick={() => void approveEntry()}>
                {approved ? "Game approved ✓" : "Approve game to hold your entry"}
              </Button>
              {!approved && <p className="mt-2 text-xs text-muted">Approve the game contract (ERC-7984 operator) first, then join.</p>}
            </div>
          )}
          {joinError && <p role="alert" className="mt-3 text-sm text-danger">{joinError}</p>}
          {actions.error && <p role="alert" className="mt-3 text-sm text-danger">{actions.error}</p>}
        </Panel>
      )}
      {isPlayer && !match.started && !match.finished && (
        <Panel title="Prepare for battle">
          <p className="text-sm text-muted">
            {myIdx !== null && data.fleetDeployed[myIdx]
              ? "Your fleet is deployed. Waiting for the other fleet and the starter draw."
              : "Deploy your fleet to get ready. The match starts once both fleets are verified."}
          </p>
          {isOpen && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(`${window.location.origin}/match/${id}`); setCopiedInvite(true); }}>
                {copiedInvite ? "Copied ✓" : "Copy invite link"}
              </Button>
              <span className="text-xs text-muted">Send it to your opponent — it opens this match directly.</span>
            </div>
          )}
          <div className="mt-4"><Button onClick={() => navigate(`/match/${id}/deploy`)}>Go to fleet deployment →</Button></div>
        </Panel>
      )}
      {match.cancelled && (
        <Panel title="Match cancelled"><p className="text-sm text-muted">This match was cancelled before it started. No stats or XP were recorded.</p></Panel>
      )}

      {/* Results */}
      {match.finished && outcome && (
        <Panel tone={outcome === "win" ? "feature" : "standard"} title={outcome === "win" ? "Victory" : outcome === "loss" ? "Defeat" : "Draw"}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Winner" value={match.winner === "0x0000000000000000000000000000000000000000" ? "Draw" : shortAddress(match.winner)} />
            <Stat label="Your hits" value={myIdx !== null ? String(match.hitsScored[myIdx]) : "—"} hint="of 3 ships" />
            <Stat label="Your attacks" value={myIdx !== null ? String(match.attacksUsed[myIdx]) : "—"} hint={`of ${12} max`} />
            <Stat label="SIGNAL XP earned" value={`+${xpForOutcome(match.ranked, outcome)}`} hint={match.ranked ? "Ranked match" : "Practice — 0 XP"} />
          </div>
          <p className="mt-3 text-sm text-muted">
            {match.ranked ? "Rating and XP are recorded onchain. Milestone rewards live on the Rewards page." : "Practice matches do not move rating or XP."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => navigate("/lobby")}>Play again</Button>
            <Button variant="secondary" onClick={() => navigate("/rewards")}>Rewards</Button>
            <Button variant="secondary" onClick={() => navigate("/profile")}>Your profile</Button>
          </div>
        </Panel>
      )}

      {/* Command bar — turn, round progress, hits at a glance */}
      {match.started && (
        <div className="panel-status flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl px-5 py-4" role="status" aria-label="Match command bar">
          <span className="text-sm"><strong className={myTurn ? "text-egyptian-bright" : "text-ink"}>{turnLabel}</strong></span>
          <span className="flex min-w-40 flex-1 items-center gap-2 text-sm text-muted">
            Round {attacksUsed} / 24
            <span className="flex flex-1 gap-0.5" role="progressbar" aria-valuenow={attacksUsed} aria-valuemin={0} aria-valuemax={24} aria-label="Round progress">
              {Array.from({ length: 24 }, (_, i) => (
                <span key={i} className={`h-2 flex-1 rounded-full ${i < attacksUsed ? "bg-egyptian-bright" : "bg-deep"}`} />
              ))}
            </span>
          </span>
          <span className="text-sm">Your hits <strong className="text-egyptian-bright">{myHits} / 3</strong></span>
          <span className="text-sm">Opponent hits <strong className="text-scarlet-bright">{oppHits} / 3</strong></span>
          <span className="text-sm text-muted">SONAR left: <strong className="text-ink">{myIdx !== null ? String(match.sonarCharges[myIdx]) : "—"}</strong> of 2</span>
        </div>
      )}

      {/* Battlefield — ONE shared frame for both waters, so the missile is
          seen travelling from your side to the enemy side. The frame is a
          single surface (Egyptian tint on your side, scarlet tint on the
          enemy side); the boards sit directly on it with no inner panel
          borders, so it reads as one battlefield, not two cards. Enemy
          waters first in DOM (mobile order), own waters first on desktop. */}
      {match.started && (
        <div ref={frameRef} className={`battle-frame relative overflow-hidden rounded-2xl border-2 border-stone-light/40 bg-gradient-to-b from-egyptian/15 via-panel/60 to-scarlet/10 p-3 sm:p-5 lg:bg-gradient-to-r lg:from-egyptian/15 lg:via-panel/60 lg:to-scarlet/10 ${frameShake ? "board-shake" : ""}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-base font-bold tracking-[0.18em]">BATTLEFIELD</span>
            <span className="flex items-center gap-2" role="group" aria-label="Board view">
              <span className="text-xs text-muted">Board view</span>
              {(["3d", "2d"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={boardMode === m}
                  onClick={() => {
                    setBoardMode(m);
                    window.localStorage.setItem("deep-signal-board-mode", m);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    boardMode === m
                      ? "border-egyptian-bright/60 bg-egyptian/20 text-egyptian-bright"
                      : "border-stone-light/25 bg-deep text-muted hover:text-ink"
                  }`}
                >
                  {m === "3d" ? "3D" : "2D"}
                </button>
              ))}
            </span>
          </div>
          {missilePath && <CrossMissile path={missilePath} onDone={() => setMissilePath(null)} />}
          <div className="grid items-start gap-6 lg:grid-cols-2">
          <section data-tour="battle-enemy" aria-label="Enemy waters" className="order-1 lg:order-2">
            <header className="mb-3">
              <h2 className="font-display text-lg font-semibold tracking-wide text-scarlet-bright">Enemy waters</h2>
              <p className="mt-0.5 text-sm text-muted">Only verified hits and misses are shown. Unattacked cells reveal nothing.</p>
            </header>
            <Board
              boardId="enemy"
              cells={enemyCells}
              selected={selected}
              onSelect={(c) => { if (!attackedByMe.has(c)) setSelected(c); }}
              interactive={myTurn && !data.attackPending}
              ariaLabel="Enemy waters board"
              disabledReason={attackDisabledReason ?? undefined}
              firingCoord={firedCoord}
              lockOnCoord={targetingCoord}
              sweeping={data.attackPending}
              explosion={explosion}
              pingRow={sonarPingRow}
              mode={boardMode}
            />
            {explosion && firedCoord !== null && (
              <VerdictBanner
                explosion={explosion}
                coord={firedCoord}
                hitsSunk={myAttacks.filter((a) => a.hit).length}
              />
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {/* One scarlet CTA at a time (ISC-05): the Attack button hides
                  while its confirm dialog is open. */}
              {!confirming && (
                <Button variant="attack" disabled={selected === null || attackDisabledReason !== null} onClick={() => setConfirming(true)}>
                  {selected === null ? "Select a cell to attack" : `Attack ${coordLabel(selected)}`}
                </Button>
              )}
              {selected !== null && <Button variant="ghost" onClick={() => { setSelected(null); setConfirming(false); }}>Clear</Button>}
            </div>
            {confirming && selected !== null && (
              <div role="alertdialog" aria-label="Confirm attack" className="mt-3 rounded-xl border border-scarlet/50 bg-scarlet/10 p-4">
                <p className="text-sm">Attack <strong>{coordLabel(selected)}</strong>? This is a public coordinate — your opponent sees where you fired, but the result is verified confidentially.</p>
                <div className="mt-3 flex gap-2">
                  <Button variant="attack" onClick={doAttack}>Confirm attack</Button>
                  <Button variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
                </div>
              </div>
            )}
            <div className="mt-4"><TxStatus phase={actions.phase} error={actions.error} /></div>
            {firedCoord !== null && (
              <AttackProgress
                coord={firedCoord}
                elapsedSec={elapsedSec}
                attackPending={data.attackPending}
                verifying={finalizer.phase === "verifying"}
                finalizerConfirmed={finalizer.phase === "confirmed"}
                revealed={attackedByMe.has(firedCoord)}
                resultHit={(() => {
                  const a = myAttacks.find((x) => x.coord === firedCoord);
                  return a ? a.hit : null;
                })()}
              />
            )}
            {data.attackPending && data.pendingAttack && (
              <p className="mt-3 text-sm text-muted" role="status">
                Attack on {coordLabel(data.pendingAttack.coord)} is being verified — the result appears here only once the reveal transaction confirms.
              </p>
            )}
          </section>

          <section aria-label="Your waters" className="order-2 lg:order-1">
            <header className="mb-3">
              <h2 className="font-display text-lg font-semibold tracking-wide text-egyptian-light">Your waters</h2>
              <p className="mt-0.5 text-sm text-muted">{myFleet ? "Your ships, decrypted for you only — never shown from the chain in plaintext." : "Your fleet positions are encrypted onchain. They are decrypted for you on load, or shown here if you deployed from this tab."}</p>
            </header>
            <Board boardId="own" cells={ownCells} ariaLabel="Your fleet board" mode={boardMode} />
            <div className="mt-3 flex gap-4 text-xs text-muted">
              <span><span className="text-egyptian-light">◆</span> Your ship</span>
              <span><span className="text-scarlet-bright">✕</span> Verified hit on you</span>
              <span>· Miss</span>
            </div>
            {!myFleet && !fleetRestoring && <p className="mt-3 text-xs text-muted">Tip: if you deployed from another tab, your ships are not shown here — the contract only stores encrypted handles, and this app never guesses positions.</p>}
            {fleetRestoring && <p className="mt-3 text-xs text-muted" role="status">Decrypting your fleet…</p>}
          </section>
          </div>
        </div>
      )}

      {/* Rail: status + sonar + log */}
      {match.started && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Match status">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Round progress" value={`${attacksUsed} / 24`} hint="attacks used, both players" />
              <Stat label="Your hits" value={myIdx !== null ? `${match.hitsScored[myIdx]} / 3` : "—"} />
              <Stat label="Opponent hits" value={oppIdx !== null ? `${match.hitsScored[oppIdx]} / 3` : "—"} />
              <Stat label="SONAR left" value={myIdx !== null ? String(match.sonarCharges[myIdx]) : "—"} hint="of 2 charges" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="danger" disabled={!isPlayer || match.finished} onClick={() => { if (window.confirm("Forfeit this match? Your opponent wins and you earn 0 XP.")) void actions.forfeitMatch(matchId); }}>
                Forfeit match
              </Button>
              {finalizer.lastTxHash && <p className="w-full break-all text-xs text-muted">Last verification tx: {finalizer.lastTxHash}</p>}
            </div>
          </Panel>

          <Panel tourId="battle-sonar" tone="feature" title="SONAR PULSE" subtitle="Scan a row. Only you see the result.">
            <SonarPanel
              charges={myIdx !== null ? match.sonarCharges[myIdx] : 0}
              disabled={!myTurn || data.attackPending || match.finished}
              disabledReason={!isPlayer ? "Only players can use SONAR." : !match.started ? "Match has not started." : match.finished ? "Match finished." : data.attackPending ? "Wait for the pending attack to verify." : !myTurn ? "SONAR is only available on your turn." : null}
              onScan={doSonar}
              scanning={sonarScanning}
              result={sonarResult}
            />
            {sonarError && <p role="alert" className="mt-3 text-sm text-danger">{sonarError}</p>}
          </Panel>

          <Panel title="Verified battle log" subtitle="Every entry below comes from an onchain AttackRevealed event.">
            {attacksLoading ? (
              <LoadingNote label="Loading history…" />
            ) : attacks.length === 0 ? (
              <EmptyState title="No attacks yet" body="Attacks appear here only after the relayer reveals and the contract verifies them." />
            ) : (
              <ol className="space-y-2 text-sm">
                {[...attacks].reverse().map((a) => (
                  <li key={a.txHash} className="flex items-center justify-between gap-2 rounded-lg bg-deep px-3 py-2">
                    <span>
                      <strong className={a.hit ? "text-scarlet-bright" : "text-stone-light"}>{a.hit ? "HIT" : "MISS"}</strong>{" "}
                      {coordLabel(a.coord)} · {address && a.attacker.toLowerCase() === address.toLowerCase() ? "you" : shortAddress(a.attacker as Address)}
                    </span>
                    <span className="text-xs text-muted">#{String(a.blockNumber)}</span>
                  </li>
                ))}
              </ol>
            )}
            {myStats && <p className="mt-4 text-xs text-muted">Your rating: {myStats.rating} · XP: {String(myStats.xp)}</p>}
          </Panel>
        </div>
      )}
    </div>
  );
}
