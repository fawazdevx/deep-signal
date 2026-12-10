// Wallet wiring: wagmi v3 + viem v2 + RainbowKit v2 (verified compatible with
// React 19). Chains: Sepolia (11155111) and local Anvil (31337).
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { http } from "wagmi";
import { anvil, sepolia } from "wagmi/chains";
import { LOCAL_RPC_URL, SEPOLIA_RPC_URL } from "../lib/network";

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
