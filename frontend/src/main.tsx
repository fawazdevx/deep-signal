import { StrictMode, useMemo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, useChainId, usePublicClient, useWalletClient } from "wagmi";
import { RainbowKitProvider, darkTheme } from "@rainbow-me/rainbowkit";
import "@rainbow-me/rainbowkit/styles.css";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { wagmiConfig } from "./wallet/config";
import { buildZamaConfig } from "./encryption/zamaConfig";
import { FheProvider } from "./encryption/FheContext";
import { FleetProvider } from "./game/FleetContext";
import App from "./App";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5_000 } },
});

/**
 * ZamaProvider (react-sdk) needs a ZamaConfig built from the live wagmi
 * clients, so it is created inside the Wagmi tree. Until the public client
 * exists, children render without it and the confidential-balance hook
 * stays idle.
 */
function ZamaRoot({ children }: { children: ReactNode }) {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const config = useMemo(
    () =>
      publicClient && walletClient
        ? buildZamaConfig(chainId, publicClient, walletClient)
        : null,
    [chainId, publicClient, walletClient],
  );
  if (!config) return <>{children}</>;
  return <ZamaProvider config={config}>{children}</ZamaProvider>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={darkTheme({ accentColor: "#1034a6", accentColorForeground: "#ffffff", borderRadius: "medium" })}>
          <ZamaRoot>
            <FheProvider>
              <FleetProvider>
                <BrowserRouter>
                  <App />
                </BrowserRouter>
              </FleetProvider>
            </FheProvider>
          </ZamaRoot>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
