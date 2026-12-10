// Guided tour / onboarding overlay for DEEP SIGNAL.
//
// - Spotlight overlay: dimmed backdrop with a cutout around the target
//   element (box-shadow trick) + a pulsing beacon dot on the target.
// - Callout card: title + plain-language explanation, step counter,
//   Next / Back / Skip / Finish.
// - Targets are found via [data-tour="..."] attributes (never class
//   selectors). Steps that need a live match (fleet deployment, battle)
//   have no fixed route: if the target is not on the current screen the
//   card is shown centred instead, with a hint and a shortcut to the Lobby.
// - Auto-starts once, on first visit to Home (localStorage flag
//   "deep-signal-tour-seen"). Skip / Finish set the flag permanently
//   until the tour is restarted from the header or Home.
// - Mobile: the callout becomes a bottom sheet. Reduced motion is
//   honoured via the global media query in index.css (ping-ring and
//   transitions are disabled there) and smooth scrolling is skipped.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";

export const TOUR_SEEN_KEY = "deep-signal-tour-seen";

export interface TourStep {
  id: string;
  /** Route to navigate to for this step; undefined = stay on the current page. */
  route?: string;
  /** [data-tour="..."] value of the element to spotlight. */
  target: string;
  title: string;
  body: string;
  /** True when the target only exists inside a live match. */
  needsMatch?: boolean;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "home-hero",
    route: "/",
    target: "home-hero",
    title: "Welcome to DEEP SIGNAL",
    body: "A 2-player Battleship where your fleet is encrypted onchain. Your opponent sees your attacks — never where your ships are. Win ranked matches to earn SIGNAL XP.",
  },
  {
    id: "home-how",
    route: "/",
    target: "home-how",
    title: "How confidentiality works",
    body: "Your ships are encrypted in your browser before they touch the chain. Hit/miss results are computed on encrypted data and only revealed after the contract verifies them. Only you can decrypt your own fleet.",
  },
  {
    id: "lobby-create",
    route: "/lobby",
    target: "lobby-create",
    title: "Create a match",
    body: "Pick Practice to learn the flow (no XP), or Ranked to move your rating and earn SIGNAL XP. You become player 0 and share the match reference with your opponent.",
  },
  {
    id: "lobby-join",
    route: "/lobby",
    target: "lobby-join",
    title: "Join by match ID",
    body: "Got a match reference from a friend? Type it here to open the match. Joining makes you player 1 — then you deploy your fleet.",
  },
  {
    id: "deploy-board",
    target: "deploy-board",
    title: "Deploy your fleet — 3 hidden ships",
    body: "Tap exactly 3 different cells, then confirm. Your positions are encrypted in your browser before anything reaches the chain — the contract only checks, on encrypted data, that they are on the board and distinct. A rejected fleet can be redeployed.",
    needsMatch: true,
  },
  {
    id: "battle-enemy",
    target: "battle-enemy",
    title: "Enemy waters — fire here",
    body: "On your turn, tap a cell on enemy waters and confirm the attack. Only verified hits and misses ever appear here; unattacked cells reveal nothing. Your own ships sit in the “Your waters” panel beside it — shown from this tab only, never from the chain.",
    needsMatch: true,
  },
  {
    id: "battle-sonar",
    target: "battle-sonar",
    title: "SONAR PULSE — scan a row",
    body: "Spend 1 of your 2 charges to scan a whole row — and it does not use your turn. Only you see the count. The match status and the verified battle log sit alongside it: every entry there comes from an onchain AttackRevealed event.",
    needsMatch: true,
  },
  {
    id: "rewards-milestones",
    route: "/rewards",
    target: "rewards-milestones",
    title: "Rewards — XP becomes claims",
    body: "Ranked wins earn SIGNAL XP. Milestones at 100 / 200 / 300 / 500 XP unlock confidential cUSDT claims — one claim per milestone per season. A failed payout is never burned; claiming again retries it.",
  },
  {
    id: "leaderboard-board",
    route: "/leaderboard",
    target: "leaderboard-board",
    title: "Leaderboard & your profile",
    body: "Top players by onchain rating. Your own rating, XP, wins and losses live on your Profile page — same data, straight from the game contract. No confidential balances are ever shown here.",
  },
];

interface TourContextValue {
  active: boolean;
  stepIndex: number | null;
  startTour: () => void;
  next: () => void;
  back: () => void;
  skip: () => void;
}

const TourContext = createContext<TourContextValue | null>(null);

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used inside <TourProvider>");
  return ctx;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function TourProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const autoStartedRef = useRef(false);

  const close = useCallback((markSeen: boolean) => {
    if (markSeen) {
      try {
        window.localStorage.setItem(TOUR_SEEN_KEY, "1");
      } catch {
        /* private mode — tour just won't remember being seen */
      }
    }
    setActive(false);
    setStepIndex(null);
  }, []);

  const goToStep = useCallback(
    (index: number) => {
      if (index < 0 || index >= TOUR_STEPS.length) return;
      const step = TOUR_STEPS[index];
      setStepIndex(index);
      setActive(true);
      if (step.route && location.pathname !== step.route) {
        navigate(step.route);
      }
    },
    [location.pathname, navigate],
  );

  const startTour = useCallback(() => {
    autoStartedRef.current = true;
    goToStep(0);
  }, [goToStep]);

  const next = useCallback(() => {
    if (stepIndex === null) return;
    if (stepIndex >= TOUR_STEPS.length - 1) close(true);
    else goToStep(stepIndex + 1);
  }, [stepIndex, goToStep, close]);

  const back = useCallback(() => {
    if (stepIndex !== null && stepIndex > 0) goToStep(stepIndex - 1);
  }, [stepIndex, goToStep]);

  const skip = useCallback(() => close(true), [close]);

  // Auto-start once, on first visit to Home.
  useEffect(() => {
    if (autoStartedRef.current || active) return;
    let seen = false;
    try {
      seen = window.localStorage.getItem(TOUR_SEEN_KEY) === "1";
    } catch {
      seen = false;
    }
    if (seen || location.pathname !== "/") return;
    autoStartedRef.current = true;
    const t = window.setTimeout(() => goToStep(0), 700);
    return () => window.clearTimeout(t);
  }, [location.pathname, active, goToStep]);

  const value = useMemo(
    () => ({ active, stepIndex, startTour, next, back, skip }),
    [active, stepIndex, startTour, next, back, skip],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      <TourOverlay />
    </TourContext.Provider>
  );
}

function TourOverlay() {
  const { active, stepIndex, next, back, skip } = useTour();
  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState<Rect | null>(null);
  const [placement, setPlacement] = useState<"below" | "above" | "sheet">("sheet");

  const step = stepIndex !== null ? TOUR_STEPS[stepIndex] : null;
  const isLast = stepIndex !== null && stepIndex >= TOUR_STEPS.length - 1;

  // Measure the target (and scroll it into view) whenever the step or
  // route changes. Retries cover route renders and async match loading.
  useEffect(() => {
    if (!active || !step) return;
    let cancelled = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) {
        setRect(null);
        setPlacement("sheet");
        return;
      }
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      // Measure after the scroll settles.
      window.setTimeout(() => {
        if (cancelled) return;
        const r = el.getBoundingClientRect();
        const nextRect: Rect = { top: r.top, left: r.left, width: r.width, height: r.height };
        setRect(nextRect);
        if (window.innerWidth < 640) setPlacement("sheet");
        else if (r.top + r.height + 260 < window.innerHeight) setPlacement("below");
        else setPlacement("above");
      }, 350);
    };
    measure();
    const t1 = window.setTimeout(measure, 600);
    const t2 = window.setTimeout(measure, 1200);
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, { passive: true });
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize);
    };
    // Re-measure on route change (step navigation) and step change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stepIndex, location.pathname]);

  // Keyboard: Esc skips, arrows move between steps.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, next, back, skip]);

  if (!active || !step || stepIndex === null) return null;

  const cardStyle: React.CSSProperties =
    placement === "sheet" || !rect
      ? { left: 12, right: 12, bottom: 12, width: "auto" }
      : placement === "below"
        ? {
            left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
            top: Math.min(rect.top + rect.height + 14, window.innerHeight - 240),
            width: 360,
          }
        : {
            left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
            top: Math.max(12, rect.top - 254),
            width: 360,
          };

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* Click-blocking backdrop. The spotlight div below paints the dim
          via a huge box-shadow, so this layer stays transparent. */}
      <div className="absolute inset-0" aria-hidden="true" />
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-2xl transition-all duration-300"
          style={{
            top: Math.max(4, rect.top - 8),
            left: Math.max(4, rect.left - 8),
            width: rect.width + 16,
            height: rect.height + 16,
            boxShadow: "0 0 0 9999px rgba(5, 13, 36, 0.82)",
            border: "2px solid #5a86ff",
          }}
        />
      )}
      {!rect && <div className="absolute inset-0 bg-abyss/80" aria-hidden="true" />}
      {/* Pulsing beacon on the target's corner. */}
      {rect && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-[92]"
          style={{ left: rect.left + rect.width - 16, top: Math.max(4, rect.top - 16) }}
        >
          <span className="ping-ring absolute inset-0 rounded-full border-2 border-egyptian-bright" />
          <span className="relative block h-7 w-7 rounded-full border-2 border-white bg-scarlet shadow-lg" />
        </span>
      )}

      {/* Callout card */}
      <div
        className="absolute z-[93] rounded-2xl border border-egyptian-bright/40 bg-surface p-5 shadow-2xl"
        style={cardStyle}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="eyebrow">Deep Signal tour</p>
          <p className="text-xs font-semibold text-muted" aria-live="polite">
            {stepIndex + 1} of {TOUR_STEPS.length}
          </p>
        </div>
        <h3 id="tour-title" className="mt-2 font-display text-lg font-semibold text-ink">
          {step.title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
        {step.needsMatch && !rect && (
          <p className="mt-3 rounded-xl border border-stone-light/25 bg-deep px-3 py-2 text-xs leading-relaxed text-muted">
            This step lights up inside a live match. Create a match in the Lobby first, then
            take the tour again from there — or keep going to see the rest.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {step.needsMatch && !rect && (
            <button
              type="button"
              onClick={() => navigate("/lobby")}
              className="rounded-xl border border-egyptian-bright/50 px-3 py-2 text-sm font-semibold text-egyptian-bright hover:bg-egyptian/10"
            >
              Open the Lobby
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={skip}
            className="rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:text-ink"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={back}
            disabled={stepIndex === 0}
            className="rounded-xl border border-stone-light/25 px-3 py-2 text-sm font-semibold text-ink disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={next}
            className="rounded-xl bg-egyptian px-4 py-2 text-sm font-bold text-white hover:bg-egyptian-mid"
          >
            {isLast ? "Finish" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
