// Zama Relayer SDK (v3) wiring — @zama-fhe/sdk 3.9.2 + @zama-fhe/react-sdk 3.9.2.
// Verified against the installed packages (not the older fhevmjs / relayer-sdk
// Gen-2 API, which this version replaced):
//   - ZamaSDK.encrypt({ values: [{ value, type: "euint8" }], contractAddress, userAddress })
//     -> { encryptedValues, inputProof }   (generic encrypted input, any contract)
//   - sdk.decryption.decryptPublicValues([handle])   -> publicly-decryptable results
//     (fleet validation, starter draw, attack hit/miss)
//   - sdk.decryption.decryptValues([{ encryptedValue, contractAddress }])
//     -> user decryption (own fleet, own SONAR count, own cUSDT balance)
//   - Relayer: cleartext() on local chains (anvil 31337), web() on Sepolia.
//     Cleartext is the official local mock transport: no real FHE, values are
//     handled in cleartext by the local relayer — never use it on Sepolia.
// The React SDK (ZamaProvider) is used for the cUSDT confidential balance;
// the game flow uses this lower-level service so the same code path drives
// fleet encryption, public decryption, and the onchain finalize callbacks.
import { ZamaSDK } from "@zama-fhe/sdk";
import type { PublicClient, WalletClient } from "viem";
import type { Address } from "../types/game";
import { SEPOLIA_CHAIN_ID } from "../lib/network";
import { buildZamaConfig } from "./zamaConfig";

export type FheMode = "cleartext" | "relayer";

export function fheModeFor(chainId: number): FheMode {
  return chainId === SEPOLIA_CHAIN_ID ? "relayer" : "cleartext";
}

const sdkByChain = new Map<number, ZamaSDK>();

export function getZamaSdk(
  chainId: number,
  publicClient: PublicClient,
  walletClient?: WalletClient,
): ZamaSDK {
  const cached = sdkByChain.get(chainId);
  if (cached) return cached;
  const sdk = new ZamaSDK(buildZamaConfig(chainId, publicClient, walletClient));
  sdkByChain.set(chainId, sdk);
  return sdk;
}

export interface EncryptedFleet {
  /** externalEuint8 handles, in ship order. */
  handles: Address[];
  /** Single input proof covering all three values. */
  inputProof: `0x${string}`;
}

/** Encrypt 3 fleet coordinates (0..24) for the game contract. */
export async function encryptFleet(
  sdk: ZamaSDK,
  gameAddress: Address,
  userAddress: Address,
  coords: [number, number, number],
): Promise<EncryptedFleet> {
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: coords.map((c) => ({ value: BigInt(c), type: "euint8" as const })),
    contractAddress: gameAddress,
    userAddress,
  });
  return { handles: encryptedValues as Address[], inputProof: inputProof as `0x${string}` };
}

/** Encrypt a single euint64 (sponsor funding for the rewards vault). */
export async function encryptUint64(
  sdk: ZamaSDK,
  tokenAddress: Address,
  userAddress: Address,
  amount: bigint,
): Promise<{ handle: Address; inputProof: `0x${string}` }> {
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ value: amount, type: "euint64" as const }],
    contractAddress: tokenAddress,
    userAddress,
  });
  return {
    handle: encryptedValues[0] as Address,
    inputProof: inputProof as `0x${string}`,
  };
}

function firstDecryptedValue(result: unknown, handle?: string): unknown {
  if (result == null) return undefined;
  if (Array.isArray(result)) return result[0];
  if (typeof result === "object") {
    const rec = result as Record<string, unknown>;
    if (handle && handle in rec) return rec[handle];
    if (Array.isArray(rec.values)) return rec.values[0];
    const vals = Object.values(rec);
    if (vals.length === 1) return vals[0];
  }
  return result;
}

function asBool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "bigint") return v !== 0n;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v !== "0" && v !== "false";
  throw new Error(`Cannot decode public-decryption result as bool: ${String(v)}`);
}

function asNumber(v: unknown): number {
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") return Number(v);
  throw new Error(`Cannot decode public-decryption result as number: ${String(v)}`);
}

/**
 * Publicly decrypt a handle that the contract marked with
 * FHE.makePubliclyDecryptable. Returns the cleartext plus the real KMS
 * `decryptionProof` from the relayer — that proof is what the finalize*
 * callbacks verify onchain via FHE.checkSignatures(handles, abi.encode(clear),
 * proof). Never fabricate a proof: an abi-encoded cleartext is NOT a KMS
 * signature and the callback would revert.
 */
export async function publicDecryptBool(
  sdk: ZamaSDK,
  handle: string,
): Promise<{ value: boolean; proof: `0x${string}` }> {
  const raw = await sdk.decryption.decryptPublicValues([handle as `0x${string}`]);
  const v = firstDecryptedValue(raw.clearValues, handle);
  return { value: asBool(v), proof: raw.decryptionProof as `0x${string}` };
}

export async function publicDecryptUint8(
  sdk: ZamaSDK,
  handle: string,
): Promise<{ value: number; proof: `0x${string}` }> {
  const raw = await sdk.decryption.decryptPublicValues([handle as `0x${string}`]);
  const v = firstDecryptedValue(raw.clearValues, handle);
  return { value: asNumber(v), proof: raw.decryptionProof as `0x${string}` };
}

/** User-decrypt a handle only this wallet is ACL-allowed to read. */
export async function userDecryptUint(
  sdk: ZamaSDK,
  handle: string,
  contractAddress: Address,
): Promise<number> {
  const raw = await sdk.decryption.decryptValues([
    { encryptedValue: handle as `0x${string}`, contractAddress },
  ]);
  return asNumber(firstDecryptedValue(raw, handle));
}

/** User-decrypt several handles (own fleet) in one call. */
export async function userDecryptMany(
  sdk: ZamaSDK,
  handles: string[],
  contractAddress: Address,
): Promise<number[]> {
  if (handles.length === 0) return [];
  const raw = await sdk.decryption.decryptValues(
    handles.map((h) => ({ encryptedValue: h as `0x${string}`, contractAddress })),
  );
  return handles.map((h) => asNumber(firstDecryptedValue(raw, h)));
}
