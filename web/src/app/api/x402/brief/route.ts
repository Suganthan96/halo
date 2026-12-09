import { NextResponse, type NextRequest } from "next/server";
import { withX402 } from "@x402/next";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { isAddress, type Address } from "viem";
import { getStocks } from "@/lib/stocks";
import { boxOf, isHaloVault, sweep, vaultOfBox } from "@/lib/revenue";

/**
 * Calliope's paid stock brief: live Coinbase tokenized-stock NAVs (Chainlink on Base), sold per
 * call over x402 for $0.01 USDC on Base Sepolia. `?vault=` names the HALO user who earns it: the
 * payment lands in that vault's RevenueBox, and once it settles the box repays the vault's
 * Morpho loan (or adds cash if there is none).
 */
const NETWORK = "eip155:84532";
const FACILITATOR = process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator";

const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR }))
  .register(NETWORK, new ExactEvmScheme())
  .onAfterSettle(async (ctx) => {
    if (!ctx.result.success) return;
    const vault = vaultOfBox(ctx.requirements.payTo);
    if (!vault) return;
    try {
      const s = await sweep(vault);
      console.log(`x402 revenue swept for ${vault}: repaid $${s.repaid}, to cash $${s.forwarded} (${s.hash})`);
    } catch (e) {
      // The USDC stays in the box; any later sweep (anyone can call it) picks it up.
      console.error("x402 sweep failed", e);
    }
  });

const vaultParam = (url: string) => new URL(url).searchParams.get("vault") as Address;

const paid = withX402(
  async (req: NextRequest) => {
    const stocks = await getStocks();
    return NextResponse.json({
      agent: "Calliope (ERC-8004 #11165)",
      for: vaultParam(req.url),
      source: "Chainlink NAV feeds for Coinbase tokenized stocks on Base mainnet",
      stocks: stocks
        .filter((s) => s.price !== undefined)
        .map((s) => ({
          symbol: s.symbol,
          name: s.name,
          nav: s.price,
          changePct: s.changePct,
          multiplier: s.multiplier,
          updatedAt: s.updatedAt,
          stale: s.stale,
        })),
    });
  },
  {
    accepts: {
      scheme: "exact",
      price: "$0.01",
      network: NETWORK,
      payTo: async (ctx) => boxOf(vaultParam(ctx.adapter.getUrl())),
    },
    description: "HALO: Calliope's live tokenized-stock brief. Revenue repays the HALO user's Morpho loan.",
    mimeType: "application/json",
  },
  server,
);

export async function GET(req: NextRequest) {
  const vault = vaultParam(req.url);
  if (!vault || !isAddress(vault) || !(await isHaloVault(vault)))
    return NextResponse.json({ error: "?vault= must be a HALO vault" }, { status: 400 });
  return paid(req);
}
