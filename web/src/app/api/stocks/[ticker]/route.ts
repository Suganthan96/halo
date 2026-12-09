import { DISCLAIMER, getCorporateActions, getProspectuses, getStocks } from "@/lib/stocks";

export async function GET(_req: Request, ctx: RouteContext<"/api/stocks/[ticker]">) {
  const { ticker } = await ctx.params;
  const t = ticker.toUpperCase().replace(/C$/, "");
  const stock = (await getStocks()).find((s) => s.ticker === t);
  if (!stock) return Response.json({ error: `Unknown stock ${ticker}` }, { status: 404 });
  const [corporateActions, prospectuses] = await Promise.all([
    getCorporateActions(stock.symbol),
    getProspectuses(stock.symbol),
  ]);
  return Response.json({ stock, corporateActions, prospectuses, disclaimer: DISCLAIMER });
}
