// Central network + contract-address config.
// Addresses come from (in priority order):
//   1. VITE_* env overrides (local dev / Vercel dashboard)
//   2. The generated deployment manifests (frontend/src/contracts/generated.ts,
//      produced from deployments/*.json by scripts/generate-abi.mjs)
// No game/vault address is ever hardcoded in a component. The cUSDTMock /
// USDTMock Sepolia addresses are verified external contracts recorded in
// deployments/sepolia.json; they arrive here through the manifest, not a literal.
import { DEPLOYMENTS } from "../contracts/generated";
import type { Address } from "../types/game";

export const SEPOLIA_CHAIN_ID = 11155111;
export const LOCAL_CHAIN_ID = 31337;

/** Staked tiers (Bronze only) — FEATURE FLAG, OFF by default.
 *  Keep false until a full live staked match (create → both pay → play →
 *  winner paid 80%) has been tested on Sepolia. Flipping this to true only
 *  reveals the tier UI; the contracts enforce the rules either way. */
export const STAKED_TIERS_ENABLED = false;

/** Bronze tier (the only tier). Entry 3 whole cUSDT per player, pot 6.
 *  Winner 80% (4.8), platform 20% (1.2). Draw refunds both entries in
 *  full. Bronze requires effective rating < 1200. */
export const BRONZE_TIER_ID = 0;
export const BRONZE_ENTRY_WHOLE = 3;
export const BRONZE_POT_WHOLE = 6;
export const BRONZE_WINNER_WHOLE = 4.8;
export const BRONZE_PLATFORM_WHOLE = 1.2;
export const BRONZE_MAX_RATING = 1200;

/** First block with DEEP SIGNAL contracts, per chain. Public Sepolia RPCs
 *  reject getLogs from block 0, so every log query must start here, not 0n.
 *  Sepolia: v2 redeployment block 12311326 (2026-12-10). Local Anvil: 0. */
export const DEPLOY_BLOCK_BY_CHAIN: Record<number, bigint> = {
  [SEPOLIA_CHAIN_ID]: 12311326n,
  [LOCAL_CHAIN_ID]: 0n,
};

export function deployBlockFor(chainId: number): bigint {
  return DEPLOY_BLOCK_BY_CHAIN[chainId] ?? 0n;
}

export const SUPPORTED_CHAINS = [SEPOLIA_CHAIN_ID, LOCAL_CHAIN_ID] as const;

export interface NetworkAddresses {
  game: Address | null;
  rewards: Address | null;
  token: Address | null;
  underlying: Address | null;
  deployed: boolean;
}

function envAddr(name: string): Address | null {
  const v = (import.meta.env[name] as string | undefined)?.trim();
  return v && v.startsWith("0x") ? (v as Address) : null;
}

export function addressesFor(chainId: number): NetworkAddresses {
  const manifest =
    chainId === SEPOLIA_CHAIN_ID ? DEPLOYMENTS.sepolia : DEPLOYMENTS.local;
  return {
    game: envAddr("VITE_GAME_ADDRESS") ?? (manifest.game as Address | null),
    rewards:
      envAddr("VITE_REWARDS_ADDRESS") ?? (manifest.rewards as Address | null),
    token: envAddr("VITE_CUSDT_ADDRESS") ?? (manifest.token as Address | null),
    underlying: manifest.underlying as Address | null,
    deployed: manifest.deployed,
  };
}

export const SEPOLIA_RPC_URL =
  (import.meta.env.VITE_SEPOLIA_RPC_URL as string | undefined) ??
  "https://ethereum-sepolia-rpc.publicnode.com";
export const LOCAL_RPC_URL =
  (import.meta.env.VITE_LOCAL_RPC_URL as string | undefined) ??
  "http://127.0.0.1:8545";

export const isSupportedChain = (chainId: number | undefined): boolean =>
  chainId === SEPOLIA_CHAIN_ID || chainId === LOCAL_CHAIN_ID;

export function chainLabel(chainId: number | undefined): string {
  if (chainId === SEPOLIA_CHAIN_ID) return "Sepolia";
  if (chainId === LOCAL_CHAIN_ID) return "Local Anvil";
  return chainId ? `Chain ${chainId}` : "No network";
}
