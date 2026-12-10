// All game writes, with plain-language transaction phases. Every write goes
// through wagmi; encrypted writes go through the Relayer SDK first.
// Fleet coordinates are encrypted in the browser and never leave it in clear.
import { useCallback, useState } from "react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import { GAME_ABI, REWARDS_ABI } from "../contracts/generated";
import { addressesFor } from "../lib/network";
import { useFhe } from "../encryption/FheContext";
import { encryptFleet } from "../encryption/fhe";
import type { Address, TxPhase } from "../types/game";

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
        setError(e instanceof Error ? friendlyError(e) : "Transaction failed.");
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
        setError(e instanceof Error ? friendlyError(e) : "Fleet deployment failed.");
        return null;
      }
    },
    [game, sdk, address, writeContractAsync, wait],
  );

  const attack = useCallback(
    async (matchId: bigint, coord: number) => {
      if (!game) return null;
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

  return {
    phase,
    error,
    clearError: () => setError(null),
    createMatch,
    joinMatch,
    cancelMatch,
    forfeitMatch,
    deployFleet,
    attack,
    useSonar,
    claimMilestone,
    contractsDeployed: Boolean(game),
  };
}

export function friendlyError(e: Error): string {
  const m = e.message;
  if (/User rejected|rejected the request/i.test(m)) return "You rejected the transaction in your wallet.";
  if (/NotYourTurn/i.test(m)) return "It is not your turn yet.";
  if (/AlreadyAttacked/i.test(m)) return "That coordinate was already attacked.";
  if (/NoSonarCharges/i.test(m)) return "You have no SONAR charges left in this match.";
  if (/AttackPending/i.test(m)) return "An attack is still being verified — wait for the result first.";
  if (/FleetAlreadyDeployed/i.test(m)) return "Your fleet is already deployed for this match.";
  if (/insufficient funds/i.test(m)) return "Insufficient funds for gas.";
  if (/chain/i.test(m) && /mismatch|wrong network/i.test(m)) return "Wrong network — switch to Sepolia or Local Anvil.";
  return m.length > 220 ? `${m.slice(0, 220)}…` : m;
}
