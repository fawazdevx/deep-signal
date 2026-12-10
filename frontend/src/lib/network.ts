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
