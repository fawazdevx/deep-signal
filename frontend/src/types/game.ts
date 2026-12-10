// Shared domain types for DEEP SIGNAL. Fleet coordinates live in memory only:
// they are never written to localStorage, URLs, or logs (see useFleetStore).
export type Address = `0x${string}`;

export const BOARD_DIM = 5;
export const BOARD_CELLS = 25;
export const SHIPS_PER_PLAYER = 3;
export const MAX_ATTACKS = 12;
export const SONAR_CHARGES = 2;

export type Coord = number; // 0..24, row = floor(c/5), col = c%5
export const coordToRow = (c: Coord): number => Math.floor(c / BOARD_DIM);
export const coordToCol = (c: Coord): number => c % BOARD_DIM;
export const coordLabel = (c: Coord): string =>
  `${"ABCDE"[coordToRow(c)]}${coordToCol(c) + 1}`;
export const rowLabel = (r: number): string => "ABCDE"[r] ?? String(r);

export type TxPhase =
  | "idle"
  | "wallet"
  | "encrypting"
  | "submitting"
  | "computing"
  | "verifying"
  | "confirmed"
  | "error";

export const TX_PHASE_LABEL: Record<TxPhase, string> = {
  idle: "",
  wallet: "Waiting for your wallet…",
  encrypting: "Encrypting before it reaches the blockchain…",
  submitting: "Submitting your encrypted move…",
  computing: "Executing confidential computation…",
  verifying: "Verifying the battle result…",
  confirmed: "Confirmed.",
  error: "Something went wrong.",
};

export interface MatchState {
  matchId: bigint;
  player0: Address;
  player1: Address;
  ranked: boolean;
  cancelled: boolean;
  started: boolean;
  finished: boolean;
  winner: Address;
  turn: number;
  starter: number;
  attacksUsed: [number, number];
  hitsScored: [number, number];
  sonarCharges: [number, number];
}

export interface PlayerStats {
  wins: number;
  losses: number;
  draws: number;
  games: number;
  rating: number;
  xp: bigint;
}

export type PendingKind =
  | "none"
  | "fleet-validation"
  | "starter"
  | "attack";

export interface AttackEvent {
  attacker: Address;
  coord: number;
  hit: boolean;
  txHash: string;
  blockNumber: bigint;
}

export const MILESTONES = [
  { xp: 100, claims: 1 },
  { xp: 200, claims: 2 },
  { xp: 300, claims: 3 },
  { xp: 500, claims: 5 },
] as const;

export function xpForOutcome(ranked: boolean, outcome: "win" | "loss" | "draw"): number {
  if (!ranked) return 0;
  // Contract: complete +5; win +20 (25 total), loss +5 (10 total), draw +8 (13 total).
  return outcome === "win" ? 25 : outcome === "loss" ? 10 : 13;
}

export function levelForXp(xp: number): { level: number; into: number; next: number } {
  // Level = every 100 XP; progress within the current 100-XP band.
  const level = Math.floor(xp / 100) + 1;
  const into = xp % 100;
  return { level, into, next: 100 };
}

export function shortAddress(a: string | undefined | null): string {
  if (!a) return "—";
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}
