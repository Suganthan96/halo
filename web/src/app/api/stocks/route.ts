import { DISCLAIMER, getStocks } from "@/lib/stocks";
import { marketStatus } from "@/lib/market";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const all = url.searchParams.get("all") === "1";
  const stocks = await getStocks();
  return Response.json({
    market: marketStatus(),
    count: stocks.length,
    tradable: stocks.filter((s) => s.tradable).length,
    disclaimer: DISCLAIMER,
    stocks: all ? stocks : stocks.filter((s) => s.tradable),
  });
}
