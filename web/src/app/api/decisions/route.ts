import { isAddress, type Address } from "viem";
import { client, dep } from "@/lib/chain";
import { haloNamesAbi, haloVaultAbi } from "@/lib/abi";

const n = { address: dep.names, abi: haloNamesAbi } as const;

/** Reads the ENS decision log: d<id>.<user>.halo.eth and its calliope./selene./you./tx. children. */
export async function GET(req: Request) {
  const v = new URL(req.url).searchParams.get("vault");
  if (!v || !isAddress(v)) return Response.json({ error: "vault required" }, { status: 400 });
  const node = await client.readContract({ address: v as Address, abi: haloVaultAbi, functionName: "node" });
  const count = Number(await client.readContract({ ...n, functionName: "decisionCount", args: [node] }));
  const ids = Array.from({ length: Math.min(count, 25) }, (_, i) => count - i);
  const text = (node: `0x${string}`, key: string) => client.readContract({ ...n, functionName: "text", args: [node, key] });
  const sub = (node: `0x${string}`, label: string) => client.readContract({ ...n, functionName: "namehashOf", args: [node, label] });
  const decisions = await Promise.all(
    ids.map(async (id) => {
      const d = await client.readContract({ ...n, functionName: "decisionNode", args: [node, BigInt(id)] });
      const [c, s, y, t] = await Promise.all([sub(d, "calliope"), sub(d, "selene"), sub(d, "you"), sub(d, "tx")]);
      const [name, kind, headline, time, calliope, verdict, selene, approval, result, txhash] = await Promise.all([
        client.readContract({ ...n, functionName: "name", args: [d] }),
        text(d, "halo.kind"),
        text(d, "description"),
        text(d, "halo.time"),
        text(c, "description"),
        text(s, "halo.verdict"),
        text(s, "description"),
        text(y, "halo.approval"),
        text(t, "halo.result"),
        text(t, "halo.txhash"),
      ]);
      return { id, name, kind, headline, time: Number(time), calliope, verdict, selene, approval, result, txhash };
    }),
  );
  return Response.json({ count, decisions });
}
