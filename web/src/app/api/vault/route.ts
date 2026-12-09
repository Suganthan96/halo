import { isAddress, type Address } from "viem";
import { readVault } from "@/lib/vault";

export async function GET(req: Request) {
  const a = new URL(req.url).searchParams.get("address");
  if (!a || !isAddress(a)) return Response.json({ error: "address required" }, { status: 400 });
  try {
    const s = await readVault(a as Address);
    return Response.json(JSON.parse(JSON.stringify(s, (_, v) => (typeof v === "bigint" ? v.toString() : v === Infinity ? null : v))));
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 200) }, { status: 500 });
  }
}
