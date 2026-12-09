import { isAddress, type Address } from "viem";
import { vaultAlerts } from "@/lib/alerts";

export type { Alert } from "@/lib/alerts";

/** Loan alerts for one vault; the open app polls this and Selene speaks new ones. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const vault = u.searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "vault required" }, { status: 400 });
  const from = u.searchParams.get("fromBlock");
  const { alerts, block } = await vaultAlerts(vault as Address, from ? BigInt(from) : undefined);
  return Response.json({ alerts, block: block.toString() });
}
