import type { ReactNode } from "react";
import { TX_PHASE_LABEL, type TxPhase } from "../types/game";
import { sanitizeErrorText } from "../lib/errors";

/* DS mark — sonar rings around a ship diamond. Replaces the generic
 * "DS" text badge: the mark reads as the game's one metaphor (a hidden
 * fleet inside a sonar sweep) at a glance. */
export function Mark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true" role="img">
      <rect x="1" y="1" width="34" height="34" rx="9" fill="#0a1e46" stroke="#5a86ff" strokeOpacity="0.5" />
      <circle cx="18" cy="18" r="11" fill="none" stroke="#5a86ff" strokeOpacity="0.35" />
      <circle cx="18" cy="18" r="7" fill="none" stroke="#5a86ff" strokeOpacity="0.55" />
      <path d="M18 11 L24 18 L18 25 L12 18 Z" fill="#1034a6" stroke="#8fb0ff" strokeWidth="1" />
      <circle cx="18" cy="18" r="1.6" fill="#f4f7fc" />
    </svg>
  );
}

/* Panel — three distinct treatments (ISC-06). Standard glass is the
 * default; "feature" marks the one featured panel per screen with an
 * Egyptian accent edge; "status" is the slim status/alert treatment. */
export function Panel({ children, className = "", title, subtitle, tone = "standard", eyebrow, tourId }: {
  children: ReactNode; className?: string; title?: string; subtitle?: string;
  tone?: "standard" | "feature" | "status"; eyebrow?: string;
  /** Renders data-tour={tourId} so the guided tour can spotlight this panel. */
  tourId?: string;
}) {
  const toneClass = tone === "feature" ? "panel-feature" : tone === "status" ? "panel-status" : "glass";
  return (
    <section className={`${toneClass} rounded-2xl p-5 sm:p-6 ${className}`} aria-label={title} data-tour={tourId}>
      {title && (
        <header className="mb-4">
          {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
          <h2 className="font-display text-lg font-semibold tracking-wide text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

/* PageHeader — every page opens with the same shell (ISC-07):
 * eyebrow (where you are), h1, one lede sentence, optional actions. */
export function PageHeader({ eyebrow, title, lede, actions }: {
  eyebrow: string; title: string; lede?: string; actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-light/15 pb-5">
      <div className="max-w-2xl">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title mt-2">{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/* Stepper — N-step progress for multi-step flows (Deploy). */
export function Stepper({ steps }: { steps: { label: string; state: "done" | "current" | "todo" }[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="h-px w-6 bg-stone-light/25" />}
          <span className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
            s.state === "done" ? "border-mint/50 bg-mint/10 text-mint"
            : s.state === "current" ? "border-egyptian-bright/60 bg-egyptian/20 text-egyptian-bright"
            : "border-stone-light/25 bg-deep text-muted"}`}>
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-current/20 font-display text-[10px]">
              {s.state === "done" ? "✓" : i + 1}
            </span>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Button({
  children, onClick, disabled, variant = "primary", className = "", type = "button", title,
}: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "danger" | "attack" | "ghost"; className?: string; type?: "button" | "submit"; title?: string;
}) {
  const styles = {
    // Primary: Egyptian-blue gradient, white ink. #1034A6 alone is too dark
    // for a flat fill with small text, so the gradient runs to the bright tint.
    primary: "bg-gradient-to-r from-egyptian via-[#0d2f8f] to-egyptian-bright text-white shadow-lg shadow-egyptian/40 hover:brightness-110 disabled:bg-surface disabled:text-muted disabled:shadow-none",
    secondary: "bg-surface text-ink border border-stone-light/25 hover:border-egyptian-bright/60 disabled:text-muted",
    danger: "bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25 disabled:text-muted",
    // Attack CTA: solid scarlet, reserved for firing an attack. White text
    // on pure scarlet #FF2400 passes for large bold button text.
    attack: "bg-scarlet text-white shadow-lg shadow-scarlet/30 hover:brightness-110 disabled:bg-surface disabled:text-muted disabled:shadow-none",
    ghost: "text-muted hover:text-ink disabled:text-muted/50",
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition duration-150 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-egyptian-bright/70 disabled:cursor-not-allowed disabled:hover:translate-y-0 ${styles} ${className}`}>
      {children}
    </button>
  );
}

export function LoadingNote({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted" role="status" aria-live="polite">
      <span className="relative flex h-2.5 w-2.5" aria-hidden>
        <span className="ping-ring absolute inline-flex h-full w-full rounded-full bg-egyptian-bright" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-egyptian-bright" />
      </span>
      {label}
    </p>
  );
}

export function TxStatus({ phase, message, error }: { phase: TxPhase; message?: string; error?: string | null }) {
  if (phase === "idle") return null;
  if (phase === "error") {
    // Defence in depth: even if a caller passes a raw error string, the
    // UI only ever renders the sanitized version.
    const safeError = error ? sanitizeErrorText(error) : "Something went wrong. Please try again.";
    return (
      <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
        {safeError}
      </div>
    );
  }
  if (phase === "confirmed") {
    return (
      <div role="status" className="rounded-xl border border-mint/40 bg-mint/10 px-4 py-3 text-sm text-mint">
        {message || "Confirmed."}
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl border border-egyptian-bright/30 bg-egyptian/5 px-4 py-3 text-sm text-ink">
      <span className="relative flex h-3 w-3" aria-hidden>
        <span className="ping-ring absolute inline-flex h-full w-full rounded-full bg-egyptian-bright" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-egyptian-bright" />
      </span>
      {message || TX_PHASE_LABEL[phase]}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-light/25 px-6 py-10 text-center">
      <p className="font-display text-base font-semibold">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-stone-light/10 bg-deep px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function DeploymentBanner({ chainId }: { chainId: number }) {
  const isSepolia = chainId === 11155111;
  return (
    <div role="note" className="panel-status rounded-xl px-4 py-3 text-sm">
      {isSepolia ? (
        <>
          <strong>Contracts not deployed on Sepolia yet.</strong> The game and rewards
          contracts have no Sepolia addresses recorded in{" "}
          <code className="rounded bg-abyss px-1">deployments/sepolia.json</code>. You can
          browse every screen, but matches cannot be created until Fawaz deploys from
          his PC. Local Anvil (chain 31337) works once the deploy script has run there.
        </>
      ) : (
        <>
          <strong>Local Anvil mode.</strong> No Sepolia contracts are deployed. Point
          the app at a local Anvil chain with contracts deployed via{" "}
          <code className="rounded bg-abyss px-1">forge script script/Deploy.s.sol</code>{" "}
          (see <code className="rounded bg-abyss px-1">deployments/31337.json</code>).
          Local FHE runs in cleartext mode — real encryption only happens on Sepolia.
        </>
      )}
    </div>
  );
}
