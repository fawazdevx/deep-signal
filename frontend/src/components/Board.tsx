// 5x5 tactical board. Coordinates are labelled A1..E5 (rows A–E, columns 1–5).
// The board never guesses: a cell is only marked HIT/MISS when the contract
// has verified it (AttackRevealed event), and a ship is only shown on the
// player's OWN board from their in-memory fleet.
import type { CSSProperties } from "react";
import { BOARD_CELLS, coordLabel, coordToCol, coordToRow } from "../types/game";

export type CellState = "empty" | "ship" | "hit" | "miss" | "selected" | "disabled";

export function Board({
  cells, onSelect, selected, interactive, ariaLabel, disabledReason,
  firingCoord, explosion, pingRow, mode = "3d",
}: {
  cells: Record<number, CellState>;
  onSelect?: (coord: number) => void;
  selected?: number | null;
  interactive?: boolean;
  ariaLabel: string;
  disabledReason?: string | null;
  /** Coord currently being fired on: a missile flies to it, then it pulses
   *  scarlet while the confidential result is being verified. */
  firingCoord?: number | null;
  /** Verified result for the fired shot: a fireball (hit) or water plume
   *  (miss) bursts on the cell. Only ever set from verified history. */
  explosion?: { coord: number; hit: boolean } | null;
  /** Row currently being sonar-scanned: shows a ping ripple across the row. */
  pingRow?: number | null;
  /** "3d" (default) renders the board with a CSS-3D isometric tilt and
   *  raised pieces; "2d" is the flat board. No WebGL, no new dependency. */
  mode?: "2d" | "3d";
}) {
  const is3d = mode === "3d";
  return (
    <div>
      <div className={`${is3d ? "board-scene board-scene-3d" : "board-scene"} ${explosion ? "board-shake" : ""}`}>
        <div
          role="grid"
          aria-label={ariaLabel}
          className={`relative grid grid-cols-[auto_repeat(5,1fr)] gap-1.5 ${is3d ? "board-grid-3d" : "board-grid-2d"}`}
        >
          <span aria-hidden className="h-9 w-6" />
          {["1", "2", "3", "4", "5"].map((c) => (
            <span key={c} aria-hidden className="flex h-6 items-end justify-center text-[11px] font-medium text-muted">{c}</span>
          ))}
          {Array.from({ length: 5 }, (_, row) => (
            <BoardRow key={row} row={row} cells={cells} onSelect={onSelect} selected={selected} interactive={interactive} firingCoord={firingCoord} explosion={explosion} pingRow={pingRow} mode={mode} />
          ))}
          {(firingCoord !== null && firingCoord !== undefined) || explosion ? (
            <div aria-hidden className="missile-overlay">
              {firingCoord !== null && firingCoord !== undefined && !explosion && (
                <MissileFlight key={`missile-${firingCoord}`} coord={firingCoord} />
              )}
              {explosion && <ExplosionBurst key={`boom-${explosion.coord}`} coord={explosion.coord} hit={explosion.hit} />}
            </div>
          ) : null}
        </div>
      </div>
      {disabledReason && <p className="mt-3 text-xs text-muted">{disabledReason}</p>}
    </div>
  );
}

/** Missile flight overlay. Positioned by grid coordinates: the overlay
 *  covers exactly the cells region (label column + header row offset by
 *  30px each), so a cell centre is (col+0.5)*20% / (row+0.5)*20% — no DOM
 *  measurement. The missile launches from below the board and arcs up
 *  to the target cell, trailing smoke, then a small impact flash. It
 *  plays once on confirm; the cell keeps pulsing scarlet while the
 *  confidential result is being verified. */
function MissileFlight({ coord }: { coord: number }) {
  const col = coord % 5;
  const row = Math.floor(coord / 5);
  return (
    <div
      className="missile-flight"
      style={{ left: `${(col + 0.5) * 20}%`, top: `${(row + 0.5) * 20}%` }}
    >
      <span className="missile-smoke" />
      <span className="missile-body">
        <span className="missile-flame" />
      </span>
      <span className="missile-impact" />
    </div>
  );
}

/** Verified-result burst on the target cell. Hit = fireball + shockwave
 *  rings + debris; miss = stone-blue water plume + droplets. Plays once. */
function ExplosionBurst({ coord, hit }: { coord: number; hit: boolean }) {
  const col = coord % 5;
  const row = Math.floor(coord / 5);
  return (
    <div
      className={`explosion-burst ${hit ? "explosion-hit" : "explosion-miss"}`}
      style={{ left: `${(col + 0.5) * 20}%`, top: `${(row + 0.5) * 20}%` }}
    >
      {hit ? (
        <>
          <span className="explosion-fireball" />
          <span className="explosion-ring" />
          <span className="explosion-ring explosion-ring-2" />
          <span className="explosion-debris" style={{ "--dx": "-34px", "--dy": "-30px" } as CSSProperties} />
          <span className="explosion-debris" style={{ "--dx": "36px", "--dy": "-24px" } as CSSProperties} />
          <span className="explosion-debris" style={{ "--dx": "-30px", "--dy": "28px" } as CSSProperties} />
          <span className="explosion-debris" style={{ "--dx": "32px", "--dy": "30px" } as CSSProperties} />
          <span className="explosion-debris" style={{ "--dx": "0px", "--dy": "-40px" } as CSSProperties} />
        </>
      ) : (
        <>
          <span className="explosion-plume" />
          <span className="explosion-ring explosion-ring-plume" />
          <span className="explosion-ring explosion-ring-plume explosion-ring-2" />
          <span className="explosion-debris explosion-droplet" style={{ "--dx": "-26px", "--dy": "-34px" } as CSSProperties} />
          <span className="explosion-debris explosion-droplet" style={{ "--dx": "28px", "--dy": "-30px" } as CSSProperties} />
          <span className="explosion-debris explosion-droplet" style={{ "--dx": "-22px", "--dy": "22px" } as CSSProperties} />
          <span className="explosion-debris explosion-droplet" style={{ "--dx": "24px", "--dy": "26px" } as CSSProperties} />
        </>
      )}
    </div>
  );
}

function BoardRow({ row, cells, onSelect, selected, interactive, firingCoord, explosion, pingRow, mode }: {
  row: number; cells: Record<number, CellState>; onSelect?: (c: number) => void; selected?: number | null; interactive?: boolean;
  firingCoord?: number | null; explosion?: { coord: number; hit: boolean } | null; pingRow?: number | null; mode?: "2d" | "3d";
}) {
  const is3d = mode === "3d";
  return (
    <>
      <span aria-hidden className="flex h-11 w-6 items-center justify-center text-[11px] font-medium text-muted">{"ABCDE"[row]}</span>
      {Array.from({ length: 5 }, (_, col) => {
        const coord = row * 5 + col;
        const state = selected === coord ? "selected" : (cells[coord] ?? "empty");
        const clickable = Boolean(interactive) && state !== "hit" && state !== "miss";
        const firing = firingCoord === coord;
        const exploding = explosion?.coord === coord;
        const pinging = pingRow === row;
        return (
          <button
            key={coord}
            type="button"
            role="gridcell"
            aria-label={`${coordLabel(coord)}${state === "ship" ? ", your ship" : state === "hit" ? ", verified hit" : state === "miss" ? ", verified miss" : ""}${firing ? ", missile inbound" : ""}${exploding ? (explosion?.hit ? ", ship destroyed" : ", miss, no ship there") : ""}`}
            disabled={!clickable}
            onClick={() => onSelect?.(coord)}
            className={`relative flex ${is3d ? "h-12 sm:h-14" : "h-11 sm:h-12"} items-center justify-center overflow-hidden rounded-md border text-xs font-semibold transition ${cellClass(state, clickable)} ${firing ? "firing-cell" : ""} ${exploding ? "explosion-cell" : ""} ${pinging ? "sonar-ping-cell" : ""} ${is3d ? "board-cell-3d" : ""}`}
          >
            {state === "hit"
              ? <span aria-hidden className="hit-crater">✕</span>
              : state === "miss"
                ? <span aria-hidden className="miss-ripple">·</span>
                : state === "ship"
                  ? <span aria-hidden className="ship-piece">◆</span>
                  : ""}
            {firing && !exploding && (
              <span aria-hidden className="pointer-events-none absolute inset-0 firing-glow" />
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
