// Battle Arena: own-fleet board + enemy-waters board, attack flow, SONAR,
// verified-only history, and the results view. Nothing here is shown as fact
// until the contract has verified it (AttackRevealed events / match state).
import { useEffect, useMemo, useState } from "react";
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
import { userDecryptUint } from "../encryption/fhe";
import { addressesFor } from "../lib/network";
import { GAME_ABI } from "../contracts/generated";
import { coordLabel, shortAddress, xpForOutcome, type Address } from "../types/game";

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
    setConfirming(false);
    await actions.attack(matchId, selected);
    setSelected(null);
  };

  const doSonar = async (row: number) => {
    if (!matchId || !game || !sdk || myIdx === null) return;
    setSonarError(null);
    setSonarScanning(true);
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
      setSonarError(e instanceof Error ? e.message.slice(0, 200) : "SONAR failed.");
    } finally {
      setSonarScanning(false);
    }
  };

  const join = async () => {
    if (!matchId) return;
    setJoinError(null);
    const hash = await actions.joinMatch(matchId);
    if (!hash) setJoinError(actions.error ?? "Could not join this match.");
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

      {/* Pending verification banner */}
      {data.pendingKind !== "none" && !match.finished && (
        <div role="status" className="panel-status rounded-xl px-4 py-3 text-sm">
          <strong>
            {data.pendingKind === "attack" ? "Attack pending verification…" : data.pendingKind === "starter" ? "Starter draw pending…" : "Fleet validation pending…"}
          </strong>{" "}
          The relayer is publicly decrypting the confidential result. Nothing is final until the verification transaction confirms.
          {finalizer.phase === "error" && (
            <span className="ml-2">
              <span className="text-danger">{finalizer.message}</span>{" "}
              <button type="button" className="font-semibold text-egyptian-bright underline" onClick={() => void finalizer.finalizePending()}>Verify now</button>
            </span>
          )}
          {finalizer.phase === "verifying" && <span className="ml-2 text-muted">{finalizer.message}</span>}
          <label className="ml-3 inline-flex items-center gap-1 text-xs text-muted">
            <input type="checkbox" checked={finalizer.autoFinalize} onChange={(e) => finalizer.setAutoFinalize(e.target.checked)} /> auto-verify
          </label>
        </div>
      )}

      {/* Join / deploy states */}
      {isOpen && !isPlayer && (
        <Panel tone="feature" title="This match is waiting for an opponent">
          <p className="text-sm text-muted">The creator is waiting. Joining makes you player 1 — you will then deploy your fleet.</p>
          <div className="mt-4 flex gap-2">
            <Button disabled={!address} onClick={join}>Join match</Button>
            <Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>
          </div>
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

      {/* Boards — enemy waters first in DOM (mobile order), own waters first on desktop */}
      {match.started && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Enemy waters" subtitle="Only verified hits and misses are shown. Unattacked cells reveal nothing." className="order-1 lg:order-2">
            <Board
              cells={enemyCells}
              selected={selected}
              onSelect={(c) => { if (!attackedByMe.has(c)) setSelected(c); }}
              interactive={myTurn && !data.attackPending}
              ariaLabel="Enemy waters board"
              disabledReason={attackDisabledReason ?? undefined}
            />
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
            {data.attackPending && data.pendingAttack && (
              <p className="mt-3 text-sm text-muted" role="status">
                Attack on {coordLabel(data.pendingAttack.coord)} is being verified — the result appears here only once the reveal transaction confirms.
              </p>
            )}
          </Panel>

          <Panel title="Your waters" subtitle={myFleet ? "Your ships are shown from this tab's memory only — never from the chain." : "Your fleet positions are encrypted onchain. They are shown here only if you deployed from this tab."} className="order-2 lg:order-1">
            <Board cells={ownCells} ariaLabel="Your fleet board" />
            <div className="mt-3 flex gap-4 text-xs text-muted">
              <span><span className="text-egyptian-light">◆</span> Your ship</span>
              <span><span className="text-scarlet-bright">✕</span> Verified hit on you</span>
              <span>· Miss</span>
            </div>
            {!myFleet && <p className="mt-3 text-xs text-muted">Tip: if you deployed from another tab, your ships are not shown here — the contract only stores encrypted handles, and this app never guesses positions.</p>}
          </Panel>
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

          <Panel tone="feature" title="SONAR PULSE" subtitle="Scan a row. Only you see the result.">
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
