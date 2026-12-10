// Shared Zama config builder (used by both the core SDK service and the
// React SDK's ZamaProvider). One config per chain:
//   - Sepolia (11155111): real relayer via web()
//   - Local anvil (31337): cleartext() mock transport
import { createConfig, type ZamaConfig } from "@zama-fhe/sdk/viem";
import { cleartext } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { anvil, sepolia as sepoliaFhe } from "@zama-fhe/sdk/chains";
import type { PublicClient, WalletClient } from "viem";
import { SEPOLIA_CHAIN_ID } from "../lib/network";

export function buildZamaConfig(
  chainId: number,
  publicClient: PublicClient,
  walletClient?: WalletClient,
): ZamaConfig {
  const fheChain = chainId === SEPOLIA_CHAIN_ID ? sepoliaFhe : anvil;
  return createConfig({
    chains: [fheChain],
    publicClient,
    // Wallet client is only needed for signing (user decryption permits).
    // Public decryption and encryption work without it; the cast keeps the
    // config buildable before a wallet connects.
    walletClient: walletClient as WalletClient,
    relayers: {
      [chainId]: chainId === SEPOLIA_CHAIN_ID ? web() : cleartext(),
    },
  } as Parameters<typeof createConfig>[0]);
}
