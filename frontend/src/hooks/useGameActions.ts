// All game writes, with plain-language transaction phases. Every write goes
// through wagmi; encrypted writes go through the Relayer SDK first.
// Fleet coordinates are encrypted in the browser and never leave it in clear.
import { useCallback, useState } from "react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import { GAME_ABI, REWARDS_ABI } from "../contracts/generated";
import { addressesFor } from "../lib/network";
import { useFhe } from "../encryption/FheContext";
import { encryptFleet, encryptUint64, userDecryptUint } from "../encryption/fhe";
import { friendlyError } from "../lib/errors";
import { BRONZE_ENTRY_WHOLE, BRONZE_TIER_ID } from "../lib/network";
import type { Address, TxPhase } from "../types/game";

/** Minimal ERC-7984 ABI fragment for the operator/balance calls the
 *  staked flow needs (the full token ABI is not in generated.ts). */
const TOKEN_OPERATOR_ABI = [
  {
    name: "setOperator",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    name: "confidentialBalanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
] as const;

// Re-exported for backwards compatibility: previously friendlyError lived here.
export { friendlyError } from "../lib/errors";

export interface ActionResult {
  hash: string;
}

export function useGameActions() {
  const chainId = useChainId();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { sdk } = useFhe();
  const { writeContractAsync } = useWriteContract();
  const [phase, setPhase] = useState<TxPhase>("idle");
  const [error, setError] = useState<string | null>(null);

  const addrs = addressesFor(chainId);
  const game = addrs.game;
  const rewards = addrs.rewards;
  const token = addrs.token;

  const run = useCallback(
    async (fn: () => Promise<string>): Promise<string | null> => {
      setError(null);
      setPhase("wallet");
      try {
        const hash = await fn();
        setPhase("confirmed");
        return hash;
      } catch (e) {
        setPhase("error");
        setError(friendlyError(e));
        return null;
      }
    },
    [],
  );

  const wait = useCallback(
    async (hash: `0x${string}`) => {
      if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
    },
    [publicClient],
  );

  const createMatch = useCallback(
    async (ranked: boolean): Promise<{ matchId: bigint; hash: string } | null> => {
      if (!game || !publicClient) return null;
      const hash = await run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "createMatch", args: [ranked] }),
      );
      if (!hash) return null;
      const receipt = await publicClient.waitForTransactionReceipt({ hash: hash as `0x${string}` });
      const log = receipt.logs.find((l) => l.address.toLowerCase() === game.toLowerCase());
      // MatchCreated(matchId, creator, ranked) — first topic-indexed uint256 arg.
      const matchId = log ? BigInt(log.topics[1] as string) : 0n;
      return { matchId, hash };
    },
    [game, publicClient, run, writeContractAsync],
  );

  const joinMatch = useCallback(
    async (matchId: bigint) => {
      if (!game) return null;
      return run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "joinMatch", args: [matchId] }),
      );
    },
    [game, run, writeContractAsync],
  );

  const cancelMatch = useCallback(
    async (matchId: bigint) => {
      if (!game) return null;
      return run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "cancelMatch", args: [matchId] }),
      );
    },
    [game, run, writeContractAsync],
  );

  const forfeitMatch = useCallback(
    async (matchId: bigint) => {
      if (!game) return null;
      return run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "forfeitMatch", args: [matchId] }),
      );
    },
    [game, run, writeContractAsync],
  );

  const deployFleet = useCallback(
    async (matchId: bigint, coords: [number, number, number]): Promise<string | null> => {
      if (!game || !sdk || !address) {
        setError("Connect your wallet and wait for the FHE SDK to initialise.");
        setPhase("error");
        return null;
      }
      setError(null);
      setPhase("encrypting");
      try {
        const { handles, inputProof } = await encryptFleet(sdk, game, address, coords);
        setPhase("submitting");
        const hash = await writeContractAsync({
          address: game,
          abi: GAME_ABI,
          functionName: "deployFleet",
          args: [matchId, handles as [Address, Address, Address], [inputProof, inputProof, inputProof] as [`0x${string}`, `0x${string}`, `0x${string}`]],
        });
        setPhase("computing");
        await wait(hash);
        setPhase("confirmed");
        return hash;
      } catch (e) {
        setPhase("error");
        setError(friendlyError(e));
        return null;
      }
    },
    [game, sdk, address, writeContractAsync, wait],
  );

  const attack = useCallback(
    async (matchId: bigint, coord: number) => {
      if (!game) return null;
      // A new attack starts from a clean slate: never carry a stale
      // "computing" / "Confirmed." from the previous attack into this one.
      setError(null);
      setPhase("submitting");
      const hash = await run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "attack", args: [matchId, coord] }),
      );
      if (hash) setPhase("computing"); // result arrives via relayer + revealAttack
      return hash;
    },
    [game, run, writeContractAsync],
  );

  const useSonar = useCallback(
    async (matchId: bigint, row: number) => {
      if (!game) return null;
      return run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "useSonar", args: [matchId, row] }),
      );
    },
    [game, run, writeContractAsync],
  );

  const claimMilestone = useCallback(
    async (milestone: number) => {
      if (!rewards) return null;
      return run(() =>
        writeContractAsync({ address: rewards, abi: REWARDS_ABI, functionName: "claimMilestone", args: [BigInt(milestone)] }),
      );
    },
    [rewards, run, writeContractAsync],
  );

  // ------------------------------------------------------------------------
  // Staked tiers — Bronze only (docs/staked-tiers.md). Hidden behind
  // STAKED_TIERS_ENABLED in the UI; the contracts enforce the rules.
  // ------------------------------------------------------------------------
  const bronzeEntryBaseUnits = useCallback(async (): Promise<bigint> => {
    if (game && publicClient) {
      try {
        const entry = await publicClient.readContract({
          address: game,
          abi: GAME_ABI,
          functionName: "bronzeEntryBaseUnits",
        });
        return entry as bigint;
      } catch {
        // Fall through to the documented default (3 whole cUSDT, 6 decimals).
      }
    }
    return BigInt(BRONZE_ENTRY_WHOLE) * 10n ** 6n;
  }, [game, publicClient]);

  /// @dev Silent-0 mitigation: ERC-7984 caps an underfunded
  ///      confidentialTransferFrom to 0 WITHOUT reverting, so the game
  ///      would record an entry it never received. Check the player's
  ///      decrypted cUSDT balance before paying an entry; a balance that
  ///      cannot be decrypted is treated as 0.
  const hasEntryBalance = useCallback(async (): Promise<boolean> => {
    if (!token || !sdk || !address || !publicClient) return false;
    try {
      const handle = await publicClient.readContract({
        address: token,
        abi: TOKEN_OPERATOR_ABI,
        functionName: "confidentialBalanceOf",
        args: [address],
      });
      const balance = await userDecryptUint(sdk, handle as string, token);
      return BigInt(balance) >= (await bronzeEntryBaseUnits());
    } catch {
      return false;
    }
  }, [token, sdk, address, publicClient, bronzeEntryBaseUnits]);

  /// @dev Authorise the game contract as ERC-7984 operator (once; the
  ///      approval lasts until the given timestamp, not per match).
  const approveGameOperator = useCallback(async (): Promise<string | null> => {
    if (!token || !game) return null;
    return run(() =>
      writeContractAsync({
        address: token,
        abi: TOKEN_OPERATOR_ABI,
        functionName: "setOperator",
        args: [game, 281474976710655], // uint48 max
      }),
    );
  }, [token, game, run, writeContractAsync]);

  const createStakedMatch = useCallback(async (): Promise<{ matchId: bigint; hash: string } | null> => {
    if (!game || !token || !sdk || !address || !publicClient) {
      setError("Connect your wallet and wait for the FHE SDK to initialise.");
      setPhase("error");
      return null;
    }
    if (!(await hasEntryBalance())) {
      setError("You need at least 3 cUSDT to enter a Bronze match. Get test cUSDT first.");
      setPhase("error");
      return null;
    }
    setError(null);
    setPhase("encrypting");
    try {
      const entry = await bronzeEntryBaseUnits();
      // Input-proof user = the game contract (it calls the token), target
      // = the token — same binding as Rewards.fundFromSponsor.
      const { handle, inputProof } = await encryptUint64(sdk, token, game, entry);
      setPhase("submitting");
      const hash = await writeContractAsync({
        address: game,
        abi: GAME_ABI,
        functionName: "createStakedMatch",
        args: [BRONZE_TIER_ID, handle as `0x${string}`, inputProof],
      });
      setPhase("computing");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const log = receipt.logs.find((l) => l.address.toLowerCase() === game.toLowerCase());
      const matchId = log ? BigInt(log.topics[1] as string) : 0n;
      setPhase("confirmed");
      return { matchId, hash };
    } catch (e) {
      setPhase("error");
      setError(friendlyError(e));
      return null;
    }
  }, [game, token, sdk, address, publicClient, hasEntryBalance, bronzeEntryBaseUnits, writeContractAsync]);

  const joinStakedMatch = useCallback(
    async (matchId: bigint) => {
      if (!game || !token || !sdk || !address) return null;
      if (!(await hasEntryBalance())) {
        setError("You need at least 3 cUSDT to enter a Bronze match. Get test cUSDT first.");
        setPhase("error");
        return null;
      }
      setError(null);
      setPhase("encrypting");
      try {
        const entry = await bronzeEntryBaseUnits();
        const { handle, inputProof } = await encryptUint64(sdk, token, game, entry);
        setPhase("submitting");
        const hash = await writeContractAsync({
          address: game,
          abi: GAME_ABI,
          functionName: "joinStakedMatch",
          args: [matchId, handle as `0x${string}`, inputProof],
        });
        setPhase("confirmed");
        return hash;
      } catch (e) {
        setPhase("error");
        setError(friendlyError(e));
        return null;
      }
    },
    [game, token, sdk, address, hasEntryBalance, bronzeEntryBaseUnits, writeContractAsync],
  );

  const claimStakedPayout = useCallback(
    async (matchId: bigint) => {
      if (!game) return null;
      return run(() =>
        writeContractAsync({ address: game, abi: GAME_ABI, functionName: "claimStakedPayout", args: [matchId] }),
      );
    },
    [game, run, writeContractAsync],
  );

  /// @dev Sponsor-fund the rewards vault (owner flow, docs/p2e-rewards.md):
  ///      short-lived operator approval for the vault, then fundFromSponsor
  ///      with the amount encrypted for the token, input-proof user = vault.
  ///      Balance is decrypted and checked first: an underfunded ERC-7984
  ///      transfer caps to 0 without reverting, so never submit blind.
  const fundVault = useCallback(
    async (wholeAmount: number): Promise<string | null> => {
      if (!rewards || !token || !sdk || !address || !publicClient) {
        setError("Connect your wallet and wait for the FHE SDK to initialise.");
        setPhase("error");
        return null;
      }
      if (!Number.isInteger(wholeAmount) || wholeAmount <= 0) {
        setError("Enter a whole cUSDT amount above zero.");
        setPhase("error");
        return null;
      }
      setError(null);
      try {
        const decimals = (await publicClient.readContract({
          address: token,
          abi: TOKEN_OPERATOR_ABI,
          functionName: "decimals",
        })) as number;
        const amount = BigInt(wholeAmount) * 10n ** BigInt(decimals);
        const handle = await publicClient.readContract({
          address: token,
          abi: TOKEN_OPERATOR_ABI,
          functionName: "confidentialBalanceOf",
          args: [address],
        });
        const balance = BigInt(await userDecryptUint(sdk, handle as string, token));
        if (balance < amount) {
          setError(`Your decrypted cUSDT balance is below ${wholeAmount} cUSDT — wrap more first.`);
          setPhase("error");
          return null;
        }
        setPhase("wallet");
        const until = Math.floor(Date.now() / 1000) + 3600; // 1 hour, never indefinite
        const approveHash = await writeContractAsync({
          address: token,
          abi: TOKEN_OPERATOR_ABI,
          functionName: "setOperator",
          args: [rewards, until],
        });
        await publicClient.waitForTransactionReceipt({ hash: approveHash });
        setPhase("encrypting");
        const encrypted = await encryptUint64(sdk, token, rewards, amount);
        setPhase("submitting");
        const hash = await writeContractAsync({
          address: rewards,
          abi: REWARDS_ABI,
          functionName: "fundFromSponsor",
          args: [encrypted.handle as `0x${string}`, encrypted.inputProof],
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setPhase("confirmed");
        return hash;
      } catch (e) {
        setPhase("error");
        setError(friendlyError(e));
        return null;
      }
    },
    [rewards, token, sdk, address, publicClient, writeContractAsync],
  );

  return {
    phase,
    error,
    clearError: () => setError(null),
    /** Return the action state to idle (used once an attack result is
     *  revealed, so "Executing confidential computation…" never sticks). */
    resetPhase: () => setPhase("idle"),
    createMatch,
    joinMatch,
    cancelMatch,
    forfeitMatch,
    deployFleet,
    attack,
    useSonar,
    claimMilestone,
    fundVault,
    approveGameOperator,
    createStakedMatch,
    joinStakedMatch,
    claimStakedPayout,
    contractsDeployed: Boolean(game),
  };
}
