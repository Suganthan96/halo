import { isAddress, type Address } from "viem";
import { client, dep } from "@/lib/chain";
import { boxOf, revenueHistory, sweep } from "@/lib/revenue";

const usdcAbi = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ name: "", type: "uint256" }] }] as const;

/** A vault's x402 revenue: its RevenueBox, unswept balance, and every past sweep (repaid / to cash). */
export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "vault required" }, { status: 400 });
  const box = await boxOf(vault as Address);
  const [pending, sweeps] = await Promise.all([
    client.readContract({ address: dep.usdc, abi: usdcAbi, functionName: "balanceOf", args: [box] }),
    revenueHistory(vault as Address),
  ]);
  return Response.json({ vault, box, pending: Number(pending) / 1e6, sweeps, endpoint: `/api/x402/brief?vault=${vault}` });
}

/** Sweep now (anyone may; the money can only repay the vault's loan or go to the vault). */
export async function POST(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "vault required" }, { status: 400 });
  return Response.json(await sweep(vault as Address));
}
