// Fleet Deployment: pick exactly 3 unique cells, encrypt them in the browser,
// and submit. The confirmation never reveals coordinates — only that the fleet
// is secured. If the relayer rejects the fleet (invalid coords), the contract
// lets the player redeploy.
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAccount } from "wagmi";
import { Board, cellsFromCoords } from "../components/Board";
import { Button, EmptyState, LoadingNote, PageHeader, Panel, Stepper, TxStatus } from "../components/ui";
import { useGameActions } from "../hooks/useGameActions";
import { useMatch, useRelayerFinalizer } from "../hooks/useMatch";
import { useFleetStore } from "../game/FleetContext";
import { coordLabel } from "../types/game";

function randomFleet(): number[] {
  const cells = Array.from({ length: 25 }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, 3).sort((a, b) => a - b);
}

export default function Deploy() {
  const { id } = useParams();
  const matchId = id ? BigInt(id) : null;
  const navigate = useNavigate();
  const { address } = useAccount();
  const data = useMatch(matchId);
  const finalizer = useRelayerFinalizer(matchId, data);
  const actions = useGameActions();
  const fleetStore = useFleetStore();
  const [selected, setSelected] = useState<number[]>([]);
  const [deployed, setDeployed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myIdx = data.myIndex;
  const myDeployed = myIdx !== null ? data.fleetDeployed[myIdx] : false;
  const myValidated = myIdx !== null ? data.fleetValidated[myIdx] : false;
  const myPending = myIdx !== null ? data.fleetValidationPending[myIdx] : false;
  const bothValidated = data.fleetValidated[0] && data.fleetValidated[1];

  const toggle = (coord: number) => {
    setSelected((prev) =>
      prev.includes(coord) ? prev.filter((c) => c !== coord) : prev.length < 3 ? [...prev, coord].sort((a, b) => a - b) : prev,
    );
  };

  const confirm = async () => {
    if (!matchId || selected.length !== 3) return;
    setError(null);
    // Keep coords in memory only, so the battle screen can show the player's own ships.
    fleetStore.setFleet(String(matchId), [...selected]);
    const hash = await actions.deployFleet(matchId, [selected[0], selected[1], selected[2]]);
    if (hash) setDeployed(true);
    else fleetStore.clearFleet(String(matchId));
  };

  const cells = useMemo(() => cellsFromCoords(selected, "ship"), [selected]);

  if (!matchId) return <EmptyState title="Invalid match" body="No match ID was given." action={<Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>} />;
  if (data.loading) return <LoadingNote label="Loading match…" />;
  if (!data.match) return <EmptyState title="Match not found" body="This match does not exist on the connected network." action={<Button variant="secondary" onClick={() => navigate("/lobby")}>Back to lobby</Button>} />;
  if (myIdx === null) {
    return (
      <Panel title="You are not a player in this match">
        <p className="text-sm text-muted">Only the two players can deploy fleets. If this is your opponent's match, ask them for the other seat — or join it from the battle screen if it is still open.</p>
        <div className="mt-4"><Button variant="secondary" onClick={() => navigate(`/match/${id}`)}>Go to match</Button></div>
      </Panel>
    );
  }

  const stepState = myValidated ? "done" as const : myDeployed || deployed ? "current" as const : "todo" as const;
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Fleet Deployment · Match #${id}`}
        title="Deploy your fleet"
        lede={`${data.match.ranked ? "Ranked" : "Practice"} · You are ${myIdx === 0 ? "Player 0 (creator)" : "Player 1 (joiner)"}${address ? ` · ${address.slice(0, 6)}…` : ""}`}
      />
      <Stepper steps={[
        { label: "Place 3 ships", state: selected.length === 3 || myDeployed || myValidated ? "done" : "current" },
        { label: "Encrypt & verify", state: stepState === "done" ? "done" : myDeployed || deployed ? "current" : "todo" },
        { label: "Enter battle", state: bothValidated ? "current" : "todo" },
      ]} />

      {myValidated || (deployed && !myPending && myValidated) ? (
        <Panel title="FLEET SECURED">
          <p className="text-mint font-semibold">Your positions are confidential.</p>
          <p className="mt-2 text-sm text-muted">
            Your fleet passed encrypted validation. {bothValidated ? "Both fleets are verified — the starter draw is being resolved." : "Waiting for your opponent's fleet to be verified."}
          </p>
          <div className="mt-4"><Button onClick={() => navigate(`/match/${id}`)}>Enter the battle arena →</Button></div>
        </Panel>
      ) : myDeployed || deployed ? (
        <Panel title="Fleet submitted — verifying">
          <p className="text-sm text-muted">
            Your fleet is encrypted before it reaches the blockchain. Your opponent cannot see your ship positions.
            The contract is now checking, on encrypted data, that all three positions are on the board and distinct.
          </p>
          <div className="mt-4"><TxStatus phase={myPending ? "verifying" : "computing"} message={myPending ? "Verifying fleet — waiting for the relayer's public decryption…" : "Fleet transaction confirming…"} /></div>
          {finalizer.phase === "error" && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-sm text-danger">{finalizer.message}</span>
              <Button variant="secondary" onClick={() => void finalizer.finalizePending()}>Verify now</Button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Verification is a public-decryption round-trip: anyone can submit it, and this app does it for you automatically.
            {finalizer.lastTxHash && <> Last verification tx: <code className="break-all">{finalizer.lastTxHash}</code></>}
          </p>
          <div className="mt-4"><Button variant="secondary" onClick={() => navigate(`/match/${id}`)}>Go to battle arena</Button></div>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel tourId="deploy-board" title="Place 3 ships" subtitle="Tap 3 different cells. You can move them until you confirm.">
            <Board cells={cells} onSelect={toggle} ariaLabel="Fleet deployment board" interactive />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => setSelected(randomFleet())}>Random placement</Button>
              <Button variant="ghost" onClick={() => setSelected([])} disabled={selected.length === 0}>Clear</Button>
              <span className="text-sm text-muted" aria-live="polite">
                {selected.length === 3 ? `Ready: ${selected.map(coordLabel).join(", ")} — shown only to you, never onchain.` : `${selected.length} of 3 ships placed`}
              </span>
            </div>
          </Panel>
          <Panel title="Confirm fleet" subtitle="Encryption happens in your browser, before anything reaches the chain.">
            <div className="space-y-3 text-sm">
              <p>Your fleet is encrypted before it reaches the blockchain. Your opponent cannot see your ship positions.</p>
              <ul className="list-disc space-y-1 pl-5 text-muted">
                <li>Exactly 3 unique cells, each 0–24.</li>
                <li>Validation runs on encrypted data — only a valid/invalid answer is ever revealed.</li>
                <li>A rejected fleet can be redeployed.</li>
              </ul>
              <Button disabled={selected.length !== 3 || actions.phase === "encrypting" || actions.phase === "submitting"} onClick={confirm} className="w-full">
                {actions.phase === "encrypting" ? "Encrypting your fleet…" : actions.phase === "submitting" ? "Submitting…" : "Confirm fleet — encrypt & deploy"}
              </Button>
              <TxStatus phase={actions.phase} error={actions.error} />
              {error && <p role="alert" className="text-danger">{error}</p>}
              <p className="text-xs text-muted">Fleet coordinates are kept in this tab's memory only, so you can see your own ships in battle. They are never stored, logged, or put in a URL.</p>
            </div>
          </Panel>
        </div>
      )}

      <Panel title="Preparation status" subtitle="Both fleets must validate before the starter draw.">
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-xl bg-deep p-4 text-sm">
              <p className="font-semibold">{i === 0 ? "Creator" : "Joiner"}{myIdx === i ? " (you)" : ""}</p>
              <p className="mt-1 text-muted">
                {data.fleetValidated[i] ? "✓ Fleet verified" : data.fleetValidationPending[i] ? "… Verifying fleet" : data.fleetDeployed[i] ? "Fleet submitted" : "Fleet not deployed yet"}
              </p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
