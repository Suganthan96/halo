import { cacheLife } from "next/cache";
import { createPublicClient, http, parseAbi, type Address } from "viem";
import { base } from "viem/chains";

// Coinbase tokenized stocks (Base docs: tokenized-stocks overview + list-tokenized-stocks).
const API = "https://api.coinbase.com/v1/tokenized-stocks";

/** A price older than this (seconds) is "stale": no trades, borrows or liquidations on it. */
export const MAX_PRICE_AGE = 26 * 3600; // 24h heartbeat + margin

type ApiToken = {
  contract_address: string;
  symbol: string;
  name: string;
  decimals: number;
  icon_url?: string;
  total_supply?: number;
  isin?: string;
  multiplier?: number;
  paused_features?: number[];
  nav_price?: number;
  nav_price_updated_at?: string;
};

export type Stock = {
  address: Address;
  symbol: string; // e.g. NVDAc
  ticker: string; // e.g. NVDA
  name: string;
  icon?: string;
  decimals: number;
  multiplier: number;
  /** 0 transfer, 1 mint, 2 burn, 3 seize */
  paused: number[];
  feed?: Address;
  price?: number;
  updatedAt?: number; // unix seconds
  prevPrice?: number;
  changePct?: number;
  stale: boolean;
  tradable: boolean;
  whyNot?: string;
};

const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function getRoundData(uint80 _roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

const client = createPublicClient({
  chain: base,
  transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org"),
  batch: { multicall: true },
});

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Coinbase API ${path} → ${res.status}`);
  return (await res.json()) as T;
}

/** The token list + feed map changes rarely. */
async function getCatalog() {
  "use cache";
  cacheLife("hours");
  const [list, feeds] = await Promise.all([
    getJson<{ tokens: ApiToken[] }>("?page_size=500&include_zero_supply=false"),
    getJson<{ nav_feeds: { contract_address: string; nav_feed_address: string }[] }>("/nav-feeds"),
  ]);
  const feedOf = new Map(feeds.nav_feeds.map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
  return list.tokens.map((t) => ({ ...t, feed: feedOf.get(t.contract_address.toLowerCase()) }));
}

type FeedRead = { price: number; updatedAt: number; prevPrice?: number };

/** Live Chainlink NAV prices (8 decimals) read on Base mainnet, refreshed every minute. */
async function readFeeds(feeds: Address[]): Promise<Record<string, FeedRead>> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const out: Record<string, FeedRead> = {};
  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const [roundId, answer, , updatedAt] = await client.readContract({
          address: feed,
          abi: FEED_ABI,
          functionName: "latestRoundData",
        });
        if (answer <= 0n) return; // a zero answer is never a price
        const price = Number(answer) / 1e8;
        // Previous close: walk back a few rounds to the last value at least ~16h older.
        let prevPrice: number | undefined;
        for (let i = 1n; i <= 12n; i++) {
          try {
            const r = await client.readContract({
              address: feed,
              abi: FEED_ABI,
              functionName: "getRoundData",
              args: [roundId - i],
            });
            if (r[1] > 0n && Number(updatedAt - r[3]) >= 12 * 3600) {
              prevPrice = Number(r[1]) / 1e8;
              break;
            }
          } catch {
            break;
          }
        }
        out[feed.toLowerCase()] = { price, updatedAt: Number(updatedAt), prevPrice };
      } catch {
        // feed unreachable → stock shows as not tradable
      }
    }),
  );
  return out;
}

export async function getStocks(): Promise<Stock[]> {
  const catalog = await getCatalog();
  const feeds = catalog.filter((t) => t.feed).map((t) => t.feed as Address);
  const reads = await readFeeds(feeds);
  const nowSec = Math.floor(Date.now() / 1000);
  const stocks = catalog.map((t): Stock => {
    const r = t.feed ? reads[t.feed.toLowerCase()] : undefined;
    const paused = t.paused_features ?? [];
    const stale = !r || nowSec - r.updatedAt > MAX_PRICE_AGE;
    const changePct = r?.prevPrice ? ((r.price - r.prevPrice) / r.prevPrice) * 100 : undefined;
    const whyNot = !t.feed
      ? "No live price feed yet"
      : !r
        ? "Price feed unavailable"
        : paused.includes(0)
          ? "Transfers paused by the issuer"
          : undefined;
    return {
      address: t.contract_address as Address,
      symbol: t.symbol,
      ticker: t.symbol.replace(/c$/, ""),
      name: t.name.replace(/\s*\(Coinbase Tokenized Stock\)\s*/i, ""),
      icon: t.icon_url,
      decimals: t.decimals,
      multiplier: t.multiplier ?? 1,
      paused,
      feed: t.feed as Address | undefined,
      price: r?.price,
      updatedAt: r?.updatedAt,
      prevPrice: r?.prevPrice,
      changePct,
      stale,
      tradable: !whyNot,
      whyNot,
    };
  });
  // Tradable first, then by name.
  return stocks.sort((a, b) => Number(b.tradable) - Number(a.tradable) || a.ticker.localeCompare(b.ticker));
}
