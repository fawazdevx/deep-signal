// FHE SDK instance provider. One ZamaSDK per chain, built from the wagmi
// public/wallet clients. The SDK is lazy: it is only created once a wallet is
// connected (signing is needed for user decryption); public decryption and
// encryption still go through the same instance.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ZamaSDK } from "@zama-fhe/sdk";
import { useAccount, useChainId, usePublicClient, useWalletClient } from "wagmi";
import { fheModeFor, getZamaSdk, type FheMode } from "./fhe";

interface FheContextValue {
  sdk: ZamaSDK | null;
  mode: FheMode;
  ready: boolean;
  error: string | null;
}

const FheContext = createContext<FheContextValue>({ sdk: null, mode: "cleartext", ready: false, error: null });

export function FheProvider({ children }: { children: ReactNode }) {
  const chainId = useChainId();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [sdk, setSdk] = useState<ZamaSDK | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mode = useMemo(() => fheModeFor(chainId), [chainId]);

  useEffect(() => {
    setSdk(null);
    setError(null);
    if (!publicClient || !address || !walletClient) return;
    try {
      const instance = getZamaSdk(chainId, publicClient, walletClient);
      setSdk(instance);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to initialise the FHE SDK.");
    }
  }, [chainId, publicClient, walletClient, address]);

  return (
    <FheContext.Provider value={{ sdk, mode, ready: Boolean(sdk), error }}>
      {children}
    </FheContext.Provider>
  );
}

export function useFhe(): FheContextValue {
  return useContext(FheContext);
}
