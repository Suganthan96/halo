import type { Address } from "viem";
import { client, dep } from "@/lib/chain";
import { haloNamesAbi, haloVaultAbi } from "@/lib/abi";

const n = { address: dep.names, abi: haloNamesAbi } as const;

/** Reads the ENS decision log: d<id>.<user>.halo.eth and its calliope./selene./you./tx. children. */
export type Decision = {
  id: number; name: string; kind: string; headline: string; time: number;
  calliope: string; verdict: string; selene: string; approval: string; result: string; txhash: string;
  agents: { calliope: string; selene: string; you: string };
};

export async function readDecisions(vault: Address, limit = 25): Promise<{ count: number; decisions: Decision[] }> {
  const node = await client.readContract({ address: vault, abi: haloVaultAbi, functionName: "node" });
  const count = Number(await client.readContract({ ...n, functionName: "decisionCount", args: [node] }));
  const ids = Array.from({ length: Math.min(count, limit) }, (_, i) => count - i);
  const text = (node: `0x${string}`, key: string) => client.readContract({ ...n, functionName: "text", args: [node, key] });
  const sub = (node: `0x${string}`, label: string) => client.readContract({ ...n, functionName: "namehashOf", args: [node, label] });
  const addr = (node: `0x${string}`) => client.readContract({ ...n, functionName: "addr", args: [node] }).catch(() => "");
  const decisions = await Promise.all(
    ids.map(async (id) => {
      const d = await client.readContract({ ...n, functionName: "decisionNode", args: [node, BigInt(id)] });
      const [c, s, y, t] = await Promise.all([sub(d, "calliope"), sub(d, "selene"), sub(d, "you"), sub(d, "tx")]);
      const [name, kind, headline, time, calliope, verdict, selene, approval, result, txhash, ca, sa, ya] = await Promise.all([
        client.readContract({ ...n, functionName: "name", args: [d] }),
        text(d, "halo.kind"), text(d, "description"), text(d, "halo.time"),
        text(c, "description"), text(s, "halo.verdict"), text(s, "description"),
        text(y, "halo.approval"), text(t, "halo.result"), text(t, "halo.txhash"),
        addr(c), addr(s), addr(y),
      ]);
      return { id, name, kind, headline, time: Number(time), calliope, verdict, selene, approval, result, txhash,
        agents: { calliope: String(ca), selene: String(sa), you: String(ya) } };
    }),
  );
  return { count, decisions };
}
