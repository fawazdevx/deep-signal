// 5x5 tactical board. Coordinates are labelled A1..E5 (rows A–E, columns 1–5).
// The board never guesses: a cell is only marked HIT/MISS when the contract
// has verified it (AttackRevealed event), and a ship is only shown on the
// player's OWN board from their in-memory fleet.
import { BOARD_CELLS, coordLabel, coordToCol, coordToRow } from "../types/game";

export type CellState = "empty" | "ship" | "hit" | "miss" | "selected" | "disabled";

export function Board({
  cells, onSelect, selected, interactive, ariaLabel, disabledReason,
  firingCoord, pingRow,
}: {
  cells: Record<number, CellState>;
  onSelect?: (coord: number) => void;
  selected?: number | null;
  interactive?: boolean;
  ariaLabel: string;
  disabledReason?: string | null;
  /** Coord currently being fired on: shows the torpedo impact animation. */
  firingCoord?: number | null;
  /** Row currently being sonar-scanned: shows a ping ripple across the row. */
  pingRow?: number | null;
}) {
  return (
    <div>
      <div
        role="grid"
        aria-label={ariaLabel}
        className="grid grid-cols-[auto_repeat(5,1fr)] gap-1.5"
      >
        <span aria-hidden className="h-9 w-6" />
        {["1", "2", "3", "4", "5"].map((c) => (
          <span key={c} aria-hidden className="flex h-6 items-end justify-center text-[11px] font-medium text-muted">{c}</span>
        ))}
        {Array.from({ length: 5 }, (_, row) => (
          <BoardRow key={row} row={row} cells={cells} onSelect={onSelect} selected={selected} interactive={interactive} firingCoord={firingCoord} pingRow={pingRow} />
        ))}
      </div>
      {disabledReason && <p className="mt-3 text-xs text-muted">{disabledReason}</p>}
    </div>
  );
}

function BoardRow({ row, cells, onSelect, selected, interactive, firingCoord, pingRow }: {
  row: number; cells: Record<number, CellState>; onSelect?: (c: number) => void; selected?: number | null; interactive?: boolean;
  firingCoord?: number | null; pingRow?: number | null;
}) {
  return (
    <>
      <span aria-hidden className="flex h-11 w-6 items-center justify-center text-[11px] font-medium text-muted">{"ABCDE"[row]}</span>
      {Array.from({ length: 5 }, (_, col) => {
        const coord = row * 5 + col;
        const state = selected === coord ? "selected" : (cells[coord] ?? "empty");
        const clickable = Boolean(interactive) && state !== "hit" && state !== "miss";
        const firing = firingCoord === coord;
        const pinging = pingRow === row;
        return (
          <button
            key={coord}
            type="button"
            role="gridcell"
            aria-label={`${coordLabel(coord)}${state === "ship" ? ", your ship" : state === "hit" ? ", verified hit" : state === "miss" ? ", verified miss" : ""}${firing ? ", torpedo inbound" : ""}`}
            disabled={!clickable}
            onClick={() => onSelect?.(coord)}
            className={`relative flex h-11 items-center justify-center overflow-hidden rounded-md border text-xs font-semibold transition sm:h-12 ${cellClass(state, clickable)} ${firing ? "firing-cell" : ""} ${pinging ? "sonar-ping-cell" : ""}`}
          >
            {state === "hit" ? "✕" : state === "miss" ? "·" : state === "ship" ? "◆" : ""}
            {firing && (
              <span aria-hidden className="pointer-events-none absolute inset-0">
                <span className="torpedo-dot" />
                <span className="splash-ring" />
                <span className="splash-ring splash-ring-2" />
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}

function cellClass(state: CellState, clickable: boolean): string {
  switch (state) {
    // Own ships: Egyptian blue — solid, unmistakable against stone water.
    case "ship": return "border-egyptian-bright/80 bg-egyptian/40 text-egyptian-light";
    // Verified hits: pure scarlet fill, bright scarlet glyph (legible on dark).
    case "hit": return "border-scarlet/80 bg-scarlet/30 text-scarlet-bright";
    case "miss": return "border-stone-light/25 bg-deep text-stone-light";
    case "selected": return "border-egyptian-bright bg-egyptian/30 text-white ring-2 ring-egyptian-bright/50";
    default: return clickable
      ? "border-stone-light/25 bg-surface hover:border-egyptian-bright/70 hover:bg-egyptian/10 cursor-pointer"
      : "border-stone-light/15 bg-deep text-muted";
  }
}

export function cellsFromCoords(coords: number[], state: CellState): Record<number, CellState> {
  const out: Record<number, CellState> = {};
  for (const c of coords) out[c] = state;
  return out;
}

export function cellsFromAttacks(
  attacks: { coord: number; hit: boolean }[],
): Record<number, CellState> {
  const out: Record<number, CellState> = {};
  for (const a of attacks) out[a.coord] = a.hit ? "hit" : "miss";
  return out;
}

export { BOARD_CELLS, coordToRow, coordToCol };
