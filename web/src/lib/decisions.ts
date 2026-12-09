import { parseAbi, type Address } from "viem";
import { client, dep } from "@/lib/chain";
import { haloNamesAbi, haloVaultAbi } from "@/lib/abi";
import { BASENAMES } from "@/lib/basenames-const";

const h = { address: dep.names, abi: haloNamesAbi } as const;
const res = { address: BASENAMES.resolver, abi: parseAbi(["function text(bytes32,string) view returns (string)"]) } as const;

/** One decision: the top-level Basename `<n>-calliope.basetest.eth`, written by the vault in the trade's own transaction. */
export type Decision = {
  id: number; name: string; kind: string; headline: string; time: number;
  calliope: string; verdict: string; selene: string; approval: string; result: string; txhash: string;
  agents: { calliope: string; selene: string; you: string };
};

/** A vault's decisions, newest first, read from Base's L2Resolver. */
export async function readDecisions(vault: Address, limit = 25): Promise<{ count: number; decisions: Decision[] }> {
  const node = await client.readContract({ address: vault, abi: haloVaultAbi, functionName: "node" });
  const [count, ag] = await Promise.all([
    client.readContract({ ...h, functionName: "decisionCount", args: [node] }).then(Number),
    client.readContract({ ...h, functionName: "agents", args: [node] }),
  ]);
  const idx = Array.from({ length: Math.min(count, limit) }, (_, i) => count - 1 - i);
  const decisions = await Promise.all(
    idx.map(async (i) => {
      const id = Number(await client.readContract({ ...h, functionName: "decisionOf", args: [node, BigInt(i)] }));
      const d = await client.readContract({ ...h, functionName: "decisionNode", args: [node, BigInt(id)] });
      const name = await client.readContract({ ...h, functionName: "name", args: [d] });
      const t = (k: string) => client.readContract({ ...res, functionName: "text", args: [d, k] });
      const [kind, headline, time, calliope, verdict, selene, approval, approver, result, txhash] = await Promise.all(
        ["halo.kind", "description", "halo.time", "halo.calliope", "halo.verdict", "halo.selene",
          "halo.approval", "halo.approver", "halo.result", "halo.txhash"].map(t),
      );
      return {
        id, name, kind, headline, time: Number(time),
        calliope, verdict, selene, approval, result, txhash,
        agents: { calliope: ag.calliope, selene: ag.selene, you: approver },
      };
    }),
  );
  return { count, decisions };
}
