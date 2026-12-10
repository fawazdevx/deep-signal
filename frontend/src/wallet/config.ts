// Wallet wiring: wagmi v3 + viem v2 + RainbowKit v2 (verified compatible with
// React 19). Chains: Sepolia (11155111) and local Anvil (31337).
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { http } from "wagmi";
import { anvil, sepolia as sepoliaChain } from "wagmi/chains";
import { LOCAL_RPC_URL, SEPOLIA_RPC_URL } from "../lib/network";

// wagmi's built-in Sepolia chain points at https://sepolia.drpc.org,
// which rejects Sepolia on its free plan ("chain is not available on free
// plan") — the wallet then fails eth_getTransactionCount when signing.
// Override the chain's RPC URLs with our working endpoint so the dapp
// (and any wallet network it adds/switches to) uses publicnode instead.
const sepolia = {
  ...sepoliaChain,
  rpcUrls: {
    default: { http: [SEPOLIA_RPC_URL] },
    public: { http: [SEPOLIA_RPC_URL] },
  },
} as typeof sepoliaChain;

const projectId =
  (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined) ??
  "00000000000000000000000000000000"; // placeholder: injected wallets work without it; WalletConnect needs a real project id from cloud.reown.com

export const wagmiConfig = getDefaultConfig({
  appName: "DEEP SIGNAL",
  projectId,
  chains: [sepolia, anvil],
  transports: {
    [sepolia.id]: http(SEPOLIA_RPC_URL),
    [anvil.id]: http(LOCAL_RPC_URL),
  },
  ssr: false,
});
