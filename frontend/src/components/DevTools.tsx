// DEV-ONLY "Simulate opponent" panel (rendered only in dev builds, via the
// header button). Lets one browser drive BOTH sides of a match against local
// contracts so Fawaz can test the full flow without a second player.
// It does NOT fake results: every opponent action is a real transaction from
// a second local wallet — anvil account #1, derived from the well-known anvil
// test mnemonic (test-only, never used anywhere except a local anvil chain).
// Opponent fleet coordinates are chosen locally and encrypted with the same
// Relayer SDK path as a real player. Requires: local anvil running, contracts
// deployed (deployments/31337.json), and the app connected to chain 31337.
import { useState } from "react";
import { createPublicClient, createWalletClient, http } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { anvil } from "viem/chains";
import { GAME_ABI } from "../contracts/generated";
import { ATTACK_REVEALED_EVENT } from "../services/events";
import { addressesFor, deployBlockFor, LOCAL_CHAIN_ID, LOCAL_RPC_URL } from "../lib/network";
import { encryptFleet, getZamaSdk, publicDecryptBool, publicDecryptUint8 } from "../encryption/fhe";
import { useAccount, useChainId } from "wagmi";
import { Button, Panel } from "./ui";
import type { Address } from "../types/game";

const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

function randomFleet(): [number, number, number] {
  const cells = Array.from({ length: 25 }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return [cells[0], cells[1], cells[2]];
}

export default function DevTools({ onClose }: { onClose: () => void }) {
  const chainId = useChainId();
  const { address } = useAccount();
  const [matchId, setMatchId] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const game = addressesFor(chainId).game;
  const isLocal = chainId === 31337;

  const say = (line: string) => setLog((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 30));

  const opponent = () => {
    const account = mnemonicToAccount(ANVIL_MNEMONIC, { accountIndex: 1 });
    const publicClient = createPublicClient({ chain: anvil, transport: http(LOCAL_RPC_URL) });
    const walletClient = createWalletClient({ account, chain: anvil, transport: http(LOCAL_RPC_URL) });
    return { account, publicClient, walletClient };
  };

  const guard = (): { id: bigint } | null => {
    if (!isLocal) { say("Refused: simulate-opponent only runs on Local Anvil (31337)."); return null; }
    if (!game) { say("Refused: no local game contract deployed (deployments/31337.json)."); return null; }
    const id = BigInt(matchId || "0");
    if (id === 0n) { say("Enter a match ID first."); return null; }
    return { id };
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    say(`${label}…`);
    try { await fn(); say(`${label} — done.`); }
    catch (e) { say(`${label} — FAILED: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`); }
    finally { setBusy(false); }
  };

  const join = () => run("Opponent joins match", async () => {
    const g = guard(); if (!g || !game) return;
    const { walletClient, publicClient } = opponent();
    const hash = await walletClient.writeContract({ address: game, abi: GAME_ABI, functionName: "joinMatch", args: [g.id] });
    await publicClient.waitForTransactionReceipt({ hash });
    say(`join tx ${hash}`);
  });

  const deploy = () => run("Opponent deploys random fleet", async () => {
    const g = guard(); if (!g || !game) return;
    const { account, publicClient, walletClient } = opponent();
    const fleet = randomFleet();
    const sdk = getZamaSdk(31337, publicClient, walletClient);
    const { handles, inputProof } = await encryptFleet(sdk, game, account.address, fleet);
    const hash = await walletClient.writeContract({
      address: game, abi: GAME_ABI, functionName: "deployFleet",
      args: [g.id, handles as [Address, Address, Address], [inputProof, inputProof, inputProof] as [`0x${string}`, `0x${string}`, `0x${string}`]],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    say(`opponent fleet deployed (coords kept out of this log) tx ${hash}`);
  });

  const finalizeAll = () => run("Finalize every pending verification", async () => {
    const g = guard(); if (!g || !game) return;
    const { publicClient, walletClient } = opponent();
    const sdk = getZamaSdk(31337, publicClient, walletClient);
    const m = (await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "getMatch", args: [g.id] })) as readonly [Address, Address, boolean, boolean, boolean, boolean, Address, number, number, readonly number[], readonly number[], readonly number[]];
    // Fleet validations
    for (const idx of [0, 1] as const) {
      const pending = await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "fleetValidationPending", args: [g.id, idx] });
      if (!pending) continue;
      const handle = await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "getFleetValidationHandle", args: [g.id, idx] });
      const { value, proof } = await publicDecryptBool(sdk, handle as string);
      const player = idx === 0 ? (m[0] as Address) : (m[1] as Address);
      const hash = await walletClient.writeContract({ address: game, abi: GAME_ABI, functionName: "finalizeFleetValidation", args: [g.id, player, value, proof] });
      await publicClient.waitForTransactionReceipt({ hash });
      say(`fleet ${idx} validated=${value}`);
    }
    // Starter draw
    const started = m[4] as boolean;
    if (!started) {
      const handle = await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "getStarterHandle", args: [g.id] });
      if (handle !== "0x0000000000000000000000000000000000000000000000000000000000000000") {
        const { value, proof } = await publicDecryptUint8(sdk, handle as string);
        const hash = await walletClient.writeContract({ address: game, abi: GAME_ABI, functionName: "finalizeStarter", args: [g.id, value, proof] });
        await publicClient.waitForTransactionReceipt({ hash });
        say(`starter = player ${value}`);
      }
    }
    // Pending attack
    const pending = await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "isAttackPending", args: [g.id] });
    if (pending) {
      const pa = (await publicClient.readContract({ address: game, abi: GAME_ABI, functionName: "pendingAttack", args: [g.id] })) as readonly [Address, number, string];
      const { value, proof } = await publicDecryptBool(sdk, pa[2] as string);
      const hash = await walletClient.writeContract({ address: game, abi: GAME_ABI, functionName: "revealAttack", args: [g.id, value, proof] });
      await publicClient.waitForTransactionReceipt({ hash });
      say(`attack on coord ${Number(pa[1])} revealed: ${value ? "HIT" : "MISS"}`);
    }
  });

  const attackAsOpponent = () => run("Opponent attacks a random unattacked cell", async () => {
    const g = guard(); if (!g || !game) return;
    const { publicClient, walletClient } = opponent();
    const logs = await publicClient.getLogs({ address: game, event: ATTACK_REVEALED_EVENT, args: { matchId: g.id }, fromBlock: deployBlockFor(LOCAL_CHAIN_ID) });
    const used = new Set(logs.filter((l) => (l.args.attacker as string)?.toLowerCase() === opponent().account.address.toLowerCase()).map((l) => Number(l.args.coord)));
    const free = Array.from({ length: 25 }, (_, i) => i).filter((c) => !used.has(c));
    const coord = free[Math.floor(Math.random() * free.length)];
    const hash = await walletClient.writeContract({ address: game, abi: GAME_ABI, functionName: "attack", args: [g.id, coord] });
    await publicClient.waitForTransactionReceipt({ hash });
    say(`opponent attacked ${coord}`);
  });

  return (
    <aside className="fixed bottom-4 right-4 z-50 w-[min(92vw,430px)]" aria-label="Simulate opponent — dev tool">
      <Panel title="Simulate opponent (dev only)" subtitle="Drives the opponent from anvil account #1 with real transactions. Local chain only.">
        <div className="space-y-3 text-sm">
          <p className="text-muted">
            Your wallet: <code className="text-ink">{address ?? "not connected"}</code><br />
            Opponent wallet: <code className="text-ink">{mnemonicToAccount(ANVIL_MNEMONIC, { accountIndex: 1 }).address}</code> (anvil #1)
          </p>
          <label className="block">
            <span className="text-xs text-muted">Match ID</span>
            <input value={matchId} onChange={(e) => setMatchId(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric"
              placeholder="e.g. 1" className="mt-1 w-full rounded-lg border border-stone-light/25 bg-deep px-3 py-2 text-ink outline-none focus:border-egyptian-bright" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={join}>Join as opponent</Button>
            <Button variant="secondary" disabled={busy} onClick={deploy}>Deploy opponent fleet</Button>
            <Button variant="secondary" disabled={busy} onClick={finalizeAll}>Verify pending</Button>
            <Button variant="secondary" disabled={busy} onClick={attackAsOpponent}>Opponent attacks</Button>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
          <div className="max-h-44 overflow-y-auto rounded-lg bg-abyss p-3 font-mono text-[11px] leading-relaxed text-muted" aria-live="polite">
            {log.length === 0 ? "No actions yet. Create a match first, then join + deploy as the opponent, then verify pending steps." : log.map((l, i) => <p key={i}>{l}</p>)}
          </div>
        </div>
      </Panel>
    </aside>
  );
}
