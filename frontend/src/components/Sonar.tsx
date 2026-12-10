// SONAR PULSE visual + controls. The sweep is decorative; the result is only
// ever shown after the contract emits SonarUsed and the requester user-decrypts
// their own count. Nobody else — not the opponent, not the public — can read it.
import { useState } from "react";
import { Button } from "./ui";

export function SonarVisual({ active, row }: { active: boolean; row: number | null }) {
  return (
    <div className="relative mx-auto h-44 w-44" aria-hidden>
      <div className="absolute inset-0 rounded-full border border-egyptian-bright/25" />
      <div className="absolute inset-4 rounded-full border border-egyptian-bright/20" />
      <div className="absolute inset-8 rounded-full border border-egyptian-bright/15" />
      <div className="absolute inset-12 rounded-full border border-egyptian-bright/10" />
      {active && <div className="sonar-sweep absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(61,107,255,0.35),transparent_90deg)]" />}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="font-display text-xs font-semibold tracking-widest text-egyptian-bright">
          {active ? "SCANNING…" : row !== null ? `ROW ${"ABCDE"[row]}` : "SONAR"}
        </span>
      </div>
      {active && <span className="ping-ring absolute inset-0 rounded-full border border-egyptian-bright/50" />}
    </div>
  );
}

export function SonarPanel({
  charges, disabled, disabledReason, onScan, scanning, result,
}: {
  charges: number;
  disabled: boolean;
  disabledReason: string | null;
  onScan: (row: number) => void;
  scanning: boolean;
  result: { row: number; count: number } | null;
}) {
  const [row, setRow] = useState<number | null>(null);
  return (
    <div className="flex flex-col items-center gap-4">
      <SonarVisual active={scanning} row={row} />
      <p className="text-sm text-muted">
        Scan one row of enemy waters. Costs 1 of your 2 charges and does not use your turn.
      </p>
      <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Choose a row to scan">
        {["A", "B", "C", "D", "E"].map((label, i) => (
          <button key={label} type="button" onClick={() => setRow(i)} disabled={disabled || scanning}
            aria-pressed={row === i}
            className={`h-10 w-10 rounded-lg border text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${row === i ? "border-egyptian-bright bg-egyptian/20 text-egyptian-bright" : "border-stone-light/25 bg-surface hover:border-egyptian-bright/60"}`}>
            {label}
          </button>
        ))}
      </div>
      <Button disabled={disabled || scanning || row === null || charges === 0} onClick={() => row !== null && onScan(row)}>
        {scanning ? "Scanning…" : `Use SONAR (${charges} left)`}
      </Button>
      {disabledReason && <p className="text-center text-xs text-muted">{disabledReason}</p>}
      {result && (
        <div role="status" className="w-full rounded-xl border border-egyptian-bright/40 bg-egyptian/10 px-4 py-3 text-center">
          <p className="font-display text-base font-semibold text-egyptian-bright">SONAR COMPLETE</p>
          <p className="text-sm">
            {result.count === 1 ? "1 enemy ship detected" : `${result.count} enemy ships detected`} — row {"ABCDE"[result.row]}
          </p>
          <p className="mt-1 text-xs text-muted">Only you can see this result. It was decrypted for your wallet alone.</p>
        </div>
      )}
    </div>
  );
}
