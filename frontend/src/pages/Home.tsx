import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAccount, useChainId, useReadContract } from "wagmi";
import { GAME_ABI } from "../contracts/generated";
import { addressesFor, chainLabel, STAKED_TIERS_ENABLED, BRONZE_ENTRY_WHOLE, BRONZE_WINNER_WHOLE, BRONZE_PLATFORM_WHOLE, BRONZE_MAX_RATING } from "../lib/network";
import { Button, Panel, Stat } from "../components/ui";
import { useTour } from "../components/Tour";
import { Board, cellsFromAttacks, cellsFromCoords } from "../components/Board";
import { usePlayerStats } from "../hooks/useStats";
import { useRewards } from "../hooks/useStats";

/* Sample board for the hero visual: ships at B3, C4, D5, a verified hit
 * on B2 and a miss on C3. Illustrative only — labelled as such. */
const HERO_CELLS = {
  ...cellsFromCoords([7, 13, 19], "ship"),
  ...cellsFromAttacks([{ coord: 6, hit: true }, { coord: 12, hit: false }]),
};

export default function Home() {
  const chainId = useChainId();
  const { address, isConnected } = useAccount();
  const navigate = useNavigate();
  const game = addressesFor(chainId).game;
  const { stats } = usePlayerStats(address);
  const { seasonId, claimAmountBaseUnits } = useRewards(address);
  const [joinId, setJoinId] = useState("");
  const { startTour } = useTour();
  const playerCount = useReadContract({
    address: game ?? undefined, abi: GAME_ABI, functionName: "playerCount",
    query: { enabled: Boolean(game), refetchInterval: 30000 },
  });

  return (
    <div className="page-stack">
      {/* No DeploymentBanner here: the status strip below is the single
          not-deployed message on this page (ISC-02). */}

      {/* Hero — split: copy left, live board visual right (ISC-03) */}
      <section data-tour="home-hero" className="grid-texture hero-wash relative overflow-hidden rounded-3xl border border-stone-light/15 px-6 py-10 sm:px-10 lg:py-12">
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="eyebrow">Confidential naval combat · Zama FHEVM</p>
            <h1 className="hero-title mt-3">
              The battlefield is public. <span className="text-egyptian-bright">The fleet is not.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              A 2-player Battleship where your ships live onchain only as encrypted handles.
              Your opponent sees attacks — never positions. Win ranked matches, earn SIGNAL XP,
              and claim confidential cUSDT rewards.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={() => navigate("/lobby")}>Play now</Button>
              <Button variant="secondary" onClick={() => navigate("/lobby?mode=ranked")}>Ranked mode</Button>
              <Button variant="ghost" onClick={startTour}>How to play — take the tour</Button>
              <Link to="/rewards" className="inline-flex items-center px-2 py-2.5 text-sm font-semibold text-egyptian-bright hover:underline">Rewards →</Link>
            </div>
            <p className="mt-5 text-xs text-muted">5×5 board · 3 ships each · 1 attack per turn · SONAR PULSE scans a row (2 charges) · first to 3 hits wins.</p>
          </div>
          <div className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-semibold tracking-wide">ENEMY WATERS — PREVIEW</p>
              <span className="rounded-full border border-scarlet/50 px-2 py-0.5 text-xs font-semibold text-scarlet-bright">HIT · B2</span>
            </div>
            <div className="mt-4">
              <Board cells={HERO_CELLS} ariaLabel="Illustrative enemy waters board" />
            </div>
            <p className="mt-4 text-xs text-muted">
              Illustrative board. In a real match, only verified hits and misses appear here —
              unattacked cells reveal nothing about the enemy fleet.
            </p>
          </div>
        </div>
      </section>

      {/* Status — one compact strip while undeployed, real stats once live (ISC-04) */}
      {!game ? (
        <div className="panel-status flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl px-5 py-4 text-sm" role="status">
          <span><strong className="text-ink">Status:</strong> <span className="text-scarlet-bright">Not deployed</span> on {chainLabel(chainId)}</span>
          <span className="text-muted">FHE transport: {chainId === 31337 ? "cleartext (local)" : "relayer (Sepolia)"}</span>
          <span className="text-muted">Rating, XP and the leaderboard appear once contracts are deployed.</span>
          <Link to="/lobby" className="font-semibold text-egyptian-bright hover:underline">See the lobby →</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Players onchain" value={playerCount.data ? String(playerCount.data) : "—"} hint="Registered players" />
          <Stat label="Your rating" value={stats ? String(stats.rating) : "—"} hint={isConnected ? "Elo-style, ranked only" : "Connect to see yours"} />
          <Stat label="Your SIGNAL XP" value={stats ? String(stats.xp) : "—"} hint="Ranked matches only" />
          <Stat label="Season" value={seasonId !== undefined ? `#${String(seasonId)}` : "—"} hint={claimAmountBaseUnits !== undefined ? `${String(claimAmountBaseUnits)} base units per claim` : "Rewards vault"} />
        </div>
      )}

      {/* Modes + join */}
      <div className="grid gap-4 md:grid-cols-2">
        <Panel tone="feature" eyebrow="Start here" title="Choose your waters" subtitle="Practice is free and earns no XP. Ranked moves your rating and earns SIGNAL XP.">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 rounded-xl bg-deep p-4">
              <div>
                <p className="font-semibold">Practice</p>
                <p className="text-sm text-muted">Learn the flow. No rating change, no XP, no stakes.</p>
              </div>
              <Button variant="secondary" onClick={() => navigate("/lobby?mode=practice")}>Create</Button>
            </div>
            <div className="flex items-start justify-between gap-3 rounded-xl border border-egyptian-bright/30 bg-deep p-4">
              <div>
                <p className="font-semibold">Ranked</p>
                <p className="text-sm text-muted">Win +25 XP · Loss +10 XP · Draw +13 XP. Rating moves after every match.</p>
              </div>
              <Button variant="secondary" onClick={() => navigate("/lobby?mode=ranked")}>Create</Button>
            </div>
          </div>
        </Panel>
        <Panel title="Join a match" subtitle="Enter the match reference your opponent shared.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (joinId) navigate(`/match/${joinId}`); }}>
            <label className="block">
              <span className="text-sm text-muted">Match ID</span>
              <input id="home-join" value={joinId} onChange={(e) => setJoinId(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric"
                placeholder="Match ID — e.g. 7" className="mt-1 w-full rounded-xl border border-stone-light/25 bg-deep px-3 py-2.5 text-sm outline-none focus:border-egyptian-bright" />
            </label>
            <Button variant="secondary" type="submit" disabled={!joinId} className="w-full">Open match</Button>
            <p className="text-xs text-muted">Joining happens on the match screen, where the contract checks that the match is open and that you are not its creator.</p>
          </form>
        </Panel>
      </div>

      {/* How it works — three steps, side by side on desktop */}
      <Panel tourId="home-how" title="How confidentiality works" subtitle="Plain language first — technical detail is one tooltip away.">
        <ol className="grid gap-4 sm:grid-cols-3">
          <li className="rounded-xl bg-deep p-4">
            <span className="font-display text-lg font-bold text-egyptian-bright">1</span>
            <p className="mt-2 font-semibold">Encrypt in your browser.</p>
            <p className="mt-1 text-sm text-muted">Your 3 ship positions are encrypted with the Zama Relayer SDK before they touch the chain. <span title="FHE.fromExternal binds the ciphertext to your wallet and the game contract.">ⓘ</span></p>
          </li>
          <li className="rounded-xl bg-deep p-4">
            <span className="font-display text-lg font-bold text-egyptian-bright">2</span>
            <p className="mt-2 font-semibold">Compute encrypted, verify in public.</p>
            <p className="mt-1 text-sm text-muted">Hit/miss, fleet validity and the starter draw are computed on encrypted data, then publicly decrypted and verified onchain. Nothing is shown as final until verification confirms.</p>
          </li>
          <li className="rounded-xl bg-deep p-4">
            <span className="font-display text-lg font-bold text-egyptian-bright">3</span>
            <p className="mt-2 font-semibold">Decrypt for your eyes only.</p>
            <p className="mt-1 text-sm text-muted">Your fleet and your SONAR results are user-decrypted with your wallet signature. Your opponent can never read them.</p>
          </li>
        </ol>
        <Link to="/leaderboard" className="mt-4 inline-block text-sm font-semibold text-egyptian-bright hover:underline">See the leaderboard →</Link>
      </Panel>

      {/* Staked tiers — Bronze is live in the contract; Silver/Gold are the
          roadmap, labelled as such. The Bronze CTA only promises staked
          play when the tier flag is on in this build. */}
      <Panel eyebrow="Play for keeps" title="Staked tiers" subtitle="Confidential entry, confidential payout. Your balance stays encrypted end to end.">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-egyptian-bright/40 bg-deep p-4">
            <p className="font-display font-bold tracking-wide text-egyptian-light">BRONZE</p>
            <p className="mt-2 text-sm text-muted">
              {BRONZE_ENTRY_WHOLE} cUSDT entry each · winner takes {BRONZE_WINNER_WHOLE} · platform {BRONZE_PLATFORM_WHOLE}.
              Rating under {BRONZE_MAX_RATING} to enter. A draw refunds both entries in full.
            </p>
            {STAKED_TIERS_ENABLED ? (
              <Button variant="secondary" className="mt-4" onClick={() => navigate("/lobby")}>
                Create Bronze match
              </Button>
            ) : (
              <>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">In live testing — opening soon</p>
                <Button variant="secondary" className="mt-3" onClick={() => navigate("/lobby")}>
                  Open the lobby
                </Button>
              </>
            )}
          </div>
          <div className="rounded-xl bg-deep p-4 opacity-70">
            <p className="font-display font-bold tracking-wide text-stone-light">SILVER</p>
            <p className="mt-2 text-sm text-muted">5 cUSDT entry · winner 80% · platform 20%. For proven captains.</p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Coming soon</p>
          </div>
          <div className="rounded-xl bg-deep p-4 opacity-70">
            <p className="font-display font-bold tracking-wide text-stone-light">GOLD</p>
            <p className="mt-2 text-sm text-muted">10 cUSDT entry · winner 80% · platform 20%. The admiral's table.</p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Coming soon</p>
          </div>
        </div>
        <p className="mt-4 text-xs text-muted">
          Entries are pulled into escrow as encrypted ERC-7984 transfers and paid out the same way —
          nobody watching the chain learns what you staked or won.
        </p>
      </Panel>

      {/* Rewards + why confidential, side by side */}
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Earn SIGNAL XP, claim cUSDT" subtitle="Ranked play pays. Milestones unlock confidential claims from the sponsor vault.">
          <ul className="space-y-2 text-sm text-muted">
            <li><strong className="text-ink">100 XP</strong> — first claim unlocked</li>
            <li><strong className="text-ink">200 XP</strong> — second claim</li>
            <li><strong className="text-ink">300 XP</strong> — third claim</li>
            <li><strong className="text-ink">500 XP</strong> — five claims total</li>
          </ul>
          <Link to="/rewards" className="mt-4 inline-block text-sm font-semibold text-egyptian-bright hover:underline">See your rewards →</Link>
        </Panel>
        <Panel title="Impossible on a transparent chain" subtitle="Why this game needs FHE, not just a server.">
          <p className="text-sm leading-relaxed text-muted">
            On a transparent chain, your fleet would be public the moment you deployed it — anyone
            could read the storage and sink you in three shots. Commit-reveal schemes fix that only
            by trusting players to reveal honestly. DEEP SIGNAL keeps fleets, SONAR results and
            balances encrypted onchain and computes the game on ciphertext, so fairness is enforced
            by cryptography, not by trust.
          </p>
        </Panel>
      </div>

      {/* Test funds help — a judge with an empty wallet should not be stuck */}
      <div className="panel-status flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl px-5 py-4 text-sm" role="note">
        <span><strong className="text-ink">New to Sepolia?</strong> <span className="text-muted">You need a little test ETH for gas — it's free and has no real value.</span></span>
        <a href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia" target="_blank" rel="noreferrer" className="font-semibold text-egyptian-bright hover:underline">Google Cloud faucet →</a>
        <a href="https://sepolia-faucet.pk910.de" target="_blank" rel="noreferrer" className="font-semibold text-egyptian-bright hover:underline">PoW faucet (no login) →</a>
      </div>

      {/* Final CTA */}
      <section className="grid-texture hero-wash relative overflow-hidden rounded-3xl border border-stone-light/15 px-6 py-10 text-center sm:px-10">
        <h2 className="hero-title">Your fleet is waiting, Captain.</h2>
        <p className="mx-auto mt-3 max-w-xl text-base text-muted">
          Create a match, send the invite link to a friend, and find out whose signal stays hidden longest.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={() => navigate("/lobby")}>Play now</Button>
          <Button variant="secondary" onClick={startTour}>Take the tour</Button>
        </div>
      </section>

      {isConnected && stats && stats.games > 0 && (
        <Panel title="Your record" subtitle="From the game contract — wins, losses, draws and rating.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Games" value={String(stats.games)} />
            <Stat label="Wins" value={String(stats.wins)} />
            <Stat label="Losses" value={String(stats.losses)} />
            <Stat label="Draws" value={String(stats.draws)} />
          </div>
        </Panel>
      )}
    </div>
  );
}
