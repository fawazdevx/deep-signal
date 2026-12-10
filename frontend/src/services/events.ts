// Typed event definitions for log queries. viem's getLogs overloads need the
// event as a parsed AbiEvent (not a bare eventName string) to type `args`
// correctly against the generated ABI.
import { parseAbiItem } from "viem";

export const ATTACK_REVEALED_EVENT = parseAbiItem(
  "event AttackRevealed(uint256 indexed matchId, address indexed attacker, uint8 coord, bool hit)",
);
export const MATCH_FINISHED_EVENT = parseAbiItem(
  "event MatchFinished(uint256 indexed matchId, address indexed winner, bool draw)",
);
export const MATCH_CREATED_EVENT = parseAbiItem(
  "event MatchCreated(uint256 indexed matchId, address indexed creator, bool ranked)",
);
