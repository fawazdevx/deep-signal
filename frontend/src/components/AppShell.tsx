import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useChainId } from "wagmi";
import { addressesFor, chainLabel, isSupportedChain, SEPOLIA_CHAIN_ID } from "../lib/network";
import { useFhe } from "../encryption/FheContext";
import { Mark } from "./ui";
import { useTour } from "./Tour";
import DevTools from "./DevTools";

const NAV = [
  { to: "/", label: "Play" },
  { to: "/lobby", label: "Lobby" },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/rewards", label: "Rewards" },
  { to: "/profile", label: "Profile" },
];

export default function AppShell() {
  const location = useLocation();
  const chainId = useChainId();
  const { isConnected } = useAccount();
  const { mode, ready } = useFhe();
  const { startTour } = useTour();
  const [menuOpen, setMenuOpen] = useState(false);
  const [devOpen, setDevOpen] = useState(false);
  const showDev = import.meta.env.DEV;
  const addrs = addressesFor(chainId);
  const onSepolia = chainId === SEPOLIA_CHAIN_ID;

  // SPA navigation keeps the old scroll position; every route should
  // start at the top like a fresh page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-abyss text-ink">
      {/* One-row header (ISC-01). The not-deployed message lives only in the
          per-page DeploymentBanner — never again as a second header strip. */}
      <header className="sticky top-0 z-40 border-b border-stone-light/15 bg-abyss/90 backdrop-blur">
        <div aria-hidden className="h-0.5 bg-gradient-to-r from-egyptian via-egyptian-bright to-scarlet" />
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="DEEP SIGNAL home">
            <Mark />
            <span className="font-display text-base font-bold tracking-[0.18em] sm:text-lg">DEEP SIGNAL</span>
          </Link>
          <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to}
                className={({ isActive }) => `relative rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-surface/60 ${isActive ? "bg-surface text-egyptian-bright" : "text-muted hover:text-ink"}`}>
                {({ isActive }) => (
                  <>
                    {n.label}
                    {isActive && <span aria-hidden className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-egyptian-bright" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${isSupportedChain(chainId) ? "border-mint/40 text-mint" : "border-danger/40 text-danger"}`}
              title={isSupportedChain(chainId) ? "Supported network" : "Unsupported network — switch to Sepolia or Local Anvil"}>
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${isSupportedChain(chainId) ? "bg-mint" : "bg-danger"}`} />
              {chainLabel(chainId)} · FHE: {mode === "cleartext" ? "Cleartext (local)" : "Relayer (Sepolia)"}
              {isConnected && !ready ? " — initialising…" : ""}
            </span>
            <button type="button" onClick={startTour}
              className="hidden rounded-full border border-egyptian-bright/50 px-2.5 py-1 text-xs font-medium text-egyptian-bright hover:bg-egyptian/10 sm:inline-flex"
              title="Step-by-step tour of the game">
              How to play
            </button>
            {showDev && (
              <button type="button" onClick={() => setDevOpen((v) => !v)}
                className="hidden rounded-full border border-stone-light/30 px-2.5 py-1 text-xs font-medium text-muted hover:text-ink xl:inline-flex"
                title="Local dev tool: drive the opponent from a second anvil wallet (dev builds only)">
                Simulate opponent
              </button>
            )}
            <ConnectButton showBalance={false} chainStatus="icon" accountStatus="address" />
            <button type="button" className="rounded-lg border border-stone-light/25 px-3 py-2 text-sm font-semibold text-ink md:hidden"
              aria-expanded={menuOpen} aria-label="Toggle navigation" onClick={() => setMenuOpen((v) => !v)}>
              {menuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="border-t border-stone-light/15 px-4 py-2 md:hidden" aria-label="Mobile">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `block rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? "bg-surface text-egyptian-bright" : "text-muted hover:text-ink"}`}>
                {n.label}
              </NavLink>
            ))}
            <p className="px-3 py-2 text-xs text-muted">{chainLabel(chainId)} · FHE: {mode === "cleartext" ? "Cleartext (local)" : "Relayer (Sepolia)"}</p>
            <button type="button" onClick={() => { setMenuOpen(false); startTour(); }}
              className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-egyptian-bright hover:bg-egyptian/10">
              How to play — take the tour
            </button>
          </nav>
        )}
      </header>
      <main key={location.pathname} className="page-enter mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
      <footer className="border-t border-stone-light/15 px-4 pb-8 pt-10">
        <div className="mx-auto grid max-w-6xl gap-8 text-sm sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5">
              <Mark />
              <span className="font-display text-base font-bold tracking-[0.18em]">DEEP SIGNAL</span>
            </div>
            <p className="mt-3 max-w-xs text-muted">
              The battlefield is public. The fleet is not. A confidential Battleship on Zama FHEVM —
              fleets encrypted in your browser, only verified results onchain.
            </p>
          </div>
          <nav aria-label="Footer">
            <p className="font-display text-xs font-bold tracking-[0.18em] text-muted">PLAY</p>
            <ul className="mt-3 space-y-2">
              {NAV.map((n) => (
                <li key={n.to}><Link to={n.to} className="text-muted transition hover:text-egyptian-bright">{n.label}</Link></li>
              ))}
            </ul>
          </nav>
          <div>
            <p className="font-display text-xs font-bold tracking-[0.18em] text-muted">CONTRACTS · SEPOLIA</p>
            <ul className="mt-3 space-y-2 text-muted">
              <li>
                Game{" "}
                {addrs.game && onSepolia ? (
                  <a href={`https://sepolia.etherscan.io/address/${addrs.game}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-egyptian-bright hover:underline">{addrs.game.slice(0, 10)}…{addrs.game.slice(-6)}</a>
                ) : <span className="font-mono text-xs">{addrs.game ? `${addrs.game.slice(0, 10)}…` : "not deployed"}</span>}
              </li>
              <li>
                Rewards{" "}
                {addrs.rewards && onSepolia ? (
                  <a href={`https://sepolia.etherscan.io/address/${addrs.rewards}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-egyptian-bright hover:underline">{addrs.rewards.slice(0, 10)}…{addrs.rewards.slice(-6)}</a>
                ) : <span className="font-mono text-xs">{addrs.rewards ? `${addrs.rewards.slice(0, 10)}…` : "not deployed"}</span>}
              </li>
              <li><a href="https://github.com/fawazdevx/deep-signal" target="_blank" rel="noreferrer" className="transition hover:text-egyptian-bright">GitHub repository</a></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-stone-light/10 pt-5 text-xs text-muted">
          <span>Built for the Zama Developer Program — Confidential Gaming.</span>
          <span>Rewards on Sepolia are testnet tokens, not real money.</span>
        </div>
      </footer>
      {showDev && devOpen && <DevTools onClose={() => setDevOpen(false)} />}
    </div>
  );
}
