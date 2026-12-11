import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAccount, useChainId } from "wagmi";
import { addressesFor, BRONZE_MAX_RATING, BRONZE_PLATFORM_WHOLE, BRONZE_WINNER_WHOLE, chainLabel, STAKED_TIERS_ENABLED } from "../lib/network";
import { Button, DeploymentBanner, PageHeader, Panel, TxStatus } from "../components/ui";
import { useGameActions } from "../hooks/useGameActions";

export default function Lobby() {
  const chainId = useChainId();
  const { isConnected } = useAccount();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [ranked, setRanked] = useState(params.get("mode") === "ranked");
  const [staked, setStaked] = useState(false);
  const [approved, setApproved] = useState(false);
  const [joinId, setJoinId] = useState("");
  const [createdId, setCreatedId] = useState<bigint | null>(null);
  const [copied, setCopied] = useState(false);
  const actions = useGameActions();
  const game = addressesFor(chainId).game;

  const create = async () => {
    if (staked) {
      const res = await actions.createStakedMatch();
      if (res && res.matchId > 0n) setCreatedId(res.matchId);
      return;
    }
    const res = await actions.createMatch(ranked);
    if (res && res.matchId > 0n) {
      setCreatedId(res.matchId);
    } else if (res) {
      // Fallback: the receipt log parse missed; let the player enter the ID.
      setCreatedId(null);
    }
  };

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Match Lobby" title="Find your opponent" lede="Create a match, share its reference, and wait for an opponent — or join one by ID." />
      {!game && <DeploymentBanner chainId={chainId} />}

      <div className="grid gap-4 md:grid-cols-2">
        <Panel tourId="lobby-create" tone="feature" title="Create a match" subtitle="You are player 0. Your opponent joins with the match reference.">
          <div className="space-y-4">
            <div role="group" aria-label="Match mode" className="grid grid-cols-2 gap-2">
              {([{ v: false, label: "Practice", hint: "No XP · no rating" }, { v: true, label: "Ranked", hint: "XP + rating" }] as const).map((m) => (
                <button key={m.label} type="button" onClick={() => setRanked(m.v)} aria-pressed={ranked === m.v}
                  className={`rounded-xl border p-4 text-left transition ${ranked === m.v ? "border-egyptian-bright bg-egyptian/10" : "border-stone-light/25 bg-deep hover:border-egyptian-bright/50"}`}>
                  <span className="block font-semibold">{m.label}</span>
                  <span className="text-xs text-muted">{m.hint}</span>
                </button>
              ))}
            </div>
            <Button disabled={!isConnected || !game || (staked && !approved)} onClick={create} className="w-full">
              {actions.phase === "wallet" || actions.phase === "submitting" ? "Waiting for wallet…" : staked ? "Create Bronze staked match" : `Create ${ranked ? "ranked" : "practice"} match`}
            </Button>
            {STAKED_TIERS_ENABLED && (
              <div className="rounded-xl border border-stone-light/25 bg-deep p-4">
                <button
                  type="button"
                  onClick={() => setStaked((v) => !v)}
                  aria-pressed={staked}
                  className={`w-full rounded-xl border p-4 text-left transition ${staked ? "border-egyptian-bright bg-egyptian/10" : "border-stone-light/25 hover:border-egyptian-bright/50"}`}
                >
                  <span className="block font-semibold">Bronze — staked · 3 cUSDT entry</span>
                  <span className="mt-1 block text-xs text-muted">
                    Winner {BRONZE_WINNER_WHOLE} cUSDT (80%) · Platform {BRONZE_PLATFORM_WHOLE} cUSDT (20%) ·
                    Pot 6 cUSDT · Draw refunds both entries · Rating under {BRONZE_MAX_RATING}
                  </span>
                </button>
                {staked && (
                  <div className="mt-3 space-y-2 text-sm">
                    <p className="text-muted">
                      Step 1: approve the game contract to hold your entry (once, ERC-7984 operator).
                      Step 2: create the match — your 3 cUSDT entry is encrypted and pulled into escrow.
                    </p>
                    <Button variant="secondary" disabled={!isConnected || !game || approved} onClick={async () => { const h = await actions.approveGameOperator(); if (h) setApproved(true); }} className="w-full">
                      {approved ? "Game approved ✓" : "Approve game to hold your entry"}
                    </Button>
                    {!approved && <p className="text-xs text-muted">Approve first, then create the match above.</p>}
                  </div>
                )}
              </div>
            )}
            {!isConnected && <p className="text-sm text-muted">Connect your wallet to create a match.</p>}
            {!game && <p className="text-sm text-muted">Disabled on {chainLabel(chainId)} — no game contract is deployed here yet.</p>}
            <TxStatus phase={actions.phase} error={actions.error} />
            {createdId !== null && createdId > 0n && (
              <div role="status" className="rounded-xl border border-mint/40 bg-mint/10 p-4">
                <p className="font-semibold text-mint">Match #{String(createdId)} created.</p>
                <p className="mt-1 text-sm text-muted">Send your opponent the invite link — it opens this match directly. They can also join with match reference #{String(createdId)} from the lobby.</p>
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(`${window.location.origin}/match/${String(createdId)}`); setCopied(true); }}>
                    {copied ? "Copied ✓" : "Copy invite link"}
                  </Button>
                  <Button onClick={() => navigate(`/match/${String(createdId)}/deploy`)}>Deploy your fleet →</Button>
                </div>
              </div>
            )}
            {createdId === null && actions.phase === "confirmed" && (
              <p className="text-sm text-muted">Match created, but the ID could not be read from the receipt. Check your wallet's transaction history for the MatchCreated event, then join by ID below.</p>
            )}
          </div>
        </Panel>

        <Panel tourId="lobby-join" title="Join a match" subtitle="Enter the match reference your opponent shared.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (joinId) navigate(`/match/${joinId}`); }}>
            <label className="block">
              <span className="text-sm text-muted">Match ID</span>
              <input value={joinId} onChange={(e) => setJoinId(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric"
                placeholder="e.g. 3" className="mt-1 w-full rounded-xl border border-stone-light/25 bg-deep px-3 py-2.5 outline-none focus:border-egyptian-bright" />
            </label>
            <Button variant="secondary" type="submit" disabled={!joinId} className="w-full">Open match</Button>
            <p className="text-xs text-muted">Joining happens on the match screen, where the contract checks that the match is open and that you are not its creator.</p>
          </form>
          <div className="mt-6 rounded-xl bg-deep p-4 text-sm">
            <p className="font-semibold">Rules, briefly</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
              <li>5×5 board, 3 ships each, 1 attack per turn.</li>
              <li>First to 3 verified hits wins; 12 attacks each without a winner is a draw.</li>
              <li>SONAR PULSE: 2 charges per player, own turn only, does not use the turn.</li>
              <li>Ranked: win 25 XP · loss 10 XP · draw 13 XP. Practice: 0 XP.</li>
              <li>Fleets are encrypted — a rejected fleet can be redeployed.</li>
            </ul>
          </div>
        </Panel>
      </div>

      {/* Open-match note — a compact strip, not a third full panel (ISC-09). */}
      <div className="panel-status rounded-2xl px-5 py-4 text-sm">
        <strong>Waiting for an opponent?</strong>{" "}
        <span className="text-muted">Matches are found by reference, not by a public lobby list — the game contract has no open-match index. Create a match and share its ID, or join with one you were given. After creating, deploy your fleet — the match starts once both fleets are verified and the starter draw resolves.</span>
      </div>
    </div>
  );
}
