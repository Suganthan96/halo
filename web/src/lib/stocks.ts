import { cacheLife } from "next/cache";
import { createPublicClient, http, parseAbi, type Address } from "viem";
import { base, baseSepolia } from "viem/chains";
import deployments from "./deployments.json";

// Coinbase tokenized stocks — Base docs: sdks/tokenized-stocks (overview + API reference) and
// build-on-base/integrate-defi/list-tokenized-stocks. Read-only API, no key.
const API = "https://api.coinbase.com/v1/tokenized-stocks";

/** Required wording from the Base docs. */
export const DISCLAIMER =
  "Coinbase tokenized stocks are only available to persons in eligible jurisdictions outside of the U.S.";

/** NAV feeds heartbeat 24h and hold their value off-hours; older than this is stale (no trades, borrows). */
export const MAX_PRICE_AGE = 26 * 3600;

/** PausableFeature ordinals. */
export const PAUSED_FEATURE = ["TRANSFER", "MINT", "BURN", "SEIZE"] as const;

type ApiToken = {
  contract_address: string;
  symbol: string;
  name: string;
  decimals: number;
  icon_url?: string;
  total_supply?: number;
  isin?: string;
  adgm_isin?: string;
  multiplier?: number;
  paused_features?: number[];
  nav_price?: number;
  nav_price_updated_at?: string;
  description?: string;
  first_mint_date?: string;
};

export type CorporateAction = {
  id: string;
  uri: string;
  symbol: string;
  description: string;
  status: "CORPORATE_ACTION_STATUS_UNSPECIFIED" | "CORPORATE_ACTION_STATUS_ANNOUNCED" | "CORPORATE_ACTION_STATUS_APPLIED";
  announced_at?: string;
  applied_at?: string;
  multiplier_before?: number;
  multiplier_after?: number;
  execution_tx_hash?: string;
};

export type Stock = {
  address: Address; // Base mainnet B20 token
  symbol: string; // NVDAc
  ticker: string; // NVDA
  name: string;
  description?: string;
  icon: string; // stable API redirect URL
  prospectus: string; // stable API redirect URL
  decimals: number;
  isin?: string;
  adgmIsin?: string;
  firstMint?: string;
  totalSupply: number; // token units (× multiplier = shares)
  /** ERC-8056 UI multiplier: shares per token. Changes with splits and reinvested dividends. */
  multiplier: number;
  pendingMultiplier?: { multiplier: number; effectiveAt: number };
  paused: string[];
  feed?: Address;
  /** chainlink-nav: Coinbase's NAV feed. market: live exchange price × multiplier (no Coinbase NAV published). */
  priceSource?: "chainlink-nav" | "market";
  price?: number; // NAV per token (total-return: underlying × multiplier)
  underlyingPrice?: number; // price ÷ multiplier
  updatedAt?: number;
  ageSeconds?: number;
  prevPrice?: number;
  changePct?: number;
  stale: boolean;
  tradable: boolean;
  whyNot?: string;
  /** HALO's Base Sepolia stand-in for this stock, if any */
  halo?: { token: Address; feed: Address; morpho: boolean };
};

const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function getRoundData(uint80 _roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

// B20 / ERC-8056 reads (from the Base docs' read-position.ts)
const B20_ABI = parseAbi([
  "function uiMultiplier() view returns (uint256)",
  "function newUIMultiplier() view returns (uint256)",
  "function effectiveAt() view returns (uint256)",
]);

const client = createPublicClient({
  chain: base,
  transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org"),
  batch: { multicall: true },
});

const sepolia = createPublicClient({
  chain: baseSepolia,
  transport: http(process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org"),
  batch: { multicall: true },
});

const haloStocks = (
  deployments as unknown as {
    stocks: Record<string, { token: Address; feed: Address; morphoMarketId?: string; priceSource?: "market" }>;
  }
).stocks;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Coinbase API ${path} → ${res.status}`);
  return (await res.json()) as T;
}

/** Full token list (paginated) + NAV feed map. Changes rarely. */
async function getCatalog() {
  "use cache";
  cacheLife("hours");
  const tokens: ApiToken[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({ page_size: "500", include_zero_supply: "false" });
    if (pageToken) q.set("page_token", pageToken);
    const page = await getJson<{ tokens: ApiToken[]; next_page_token?: string }>(`?${q}`);
    tokens.push(...page.tokens);
    pageToken = page.next_page_token;
  } while (pageToken);
  const feeds = await getJson<{ nav_feeds: { contract_address: string; nav_feed_address: string }[] }>("/nav-feeds");
  const feedOf = new Map(feeds.nav_feeds.map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
  return tokens.map((t) => ({ ...t, feed: feedOf.get(t.contract_address.toLowerCase()) }));
}

type FeedRead = { price: number; updatedAt: number; prevPrice?: number };

/** Live Chainlink NAV prices (8 decimals) on Base mainnet, refreshed every minute. */
async function readFeeds(feeds: Address[]): Promise<Record<string, FeedRead>> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const out: Record<string, FeedRead> = {};
  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const [roundId, answer, , updatedAt] = await client.readContract({ address: feed, abi: FEED_ABI, functionName: "latestRoundData" });
        if (answer <= 0n) return; // zero is never a usable price
        let prevPrice: number | undefined;
        for (let i = 1n; i <= 12n; i++) {
          try {
            const r = await client.readContract({ address: feed, abi: FEED_ABI, functionName: "getRoundData", args: [roundId - i] });
            if (r[1] > 0n && Number(updatedAt - r[3]) >= 12 * 3600) {
              prevPrice = Number(r[1]) / 1e8;
              break;
            }
          } catch {
            break;
          }
        }
        out[feed.toLowerCase()] = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), prevPrice };
      } catch {}
    }),
  );
  return out;
}

/**
 * Stocks Coinbase lists without a NAV feed: HALO's mirror feed on Base Sepolia carries the live exchange
 * price × the token's multiplier, stamped with the real trade time (scripts/mirror-prices.mjs).
 */
async function readMirrorFeeds(feeds: Address[]): Promise<Record<string, FeedRead>> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const out: Record<string, FeedRead> = {};
  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const [, answer, , updatedAt] = await sepolia.readContract({ address: feed, abi: FEED_ABI, functionName: "latestRoundData" });
        if (answer > 0n) out[feed.toLowerCase()] = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt) };
      } catch {}
    }),
  );
  return out;
}

/** Pending ERC-8056 multiplier updates (split / dividend scheduled but not yet effective). */
async function readPendingMultipliers(tokens: Address[]) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const now = Math.floor(Date.now() / 1000);
  const out: Record<string, { multiplier: number; effectiveAt: number }> = {};
  await Promise.all(
    tokens.map(async (t) => {
      try {
        const [eff, next] = await Promise.all([
          client.readContract({ address: t, abi: B20_ABI, functionName: "effectiveAt" }),
          client.readContract({ address: t, abi: B20_ABI, functionName: "newUIMultiplier" }),
        ]);
        // Docs: pending iff effectiveAt() > block.timestamp (never test effectiveAt == 0).
        if (Number(eff) > now) out[t.toLowerCase()] = { multiplier: Number(next) / 1e18, effectiveAt: Number(eff) };
      } catch {}
    }),
  );
  return out;
}

/** Household names first, in this order; everything else after (ranked by value issued on Base). */
const FAMOUS = [
  "AAPL", "NVDA", "MSFT", "GOOGL", "AMZN", "META", "TSLA", "NFLX", "AVGO", "BRK.B",
  "AMD", "ANT", "SPCX", "PLTR", "ORCL", "JNJ", "LLY", "KO", "MCD", "SBUX",
  "DIS", "NKE", "INTC", "CRM", "ADBE", "QCOM", "UBER", "PYPL", "COIN", "HOOD",
  "MSTR", "CRCL", "BA", "BAC", "PFE", "UNH", "SONY", "SNAP", "RBLX", "SPOT",
  "SHOP", "ABNB", "DELL", "MU", "ARM", "GME", "AMC", "RIVN", "F", "SNDK",
];
const fame = (t: string) => {
  const i = FAMOUS.indexOf(t);
  return i === -1 ? FAMOUS.length : i;
};

export async function getStocks(): Promise<Stock[]> {
  const catalog = await getCatalog();
  const withFeed = catalog.filter((t) => t.feed);
  const marketPriced = Object.values(haloStocks).filter((h) => h.priceSource === "market").map((h) => h.feed);
  const [reads, mirrorReads, pending] = await Promise.all([
    readFeeds(withFeed.map((t) => t.feed as Address)),
    readMirrorFeeds(marketPriced),
    readPendingMultipliers(catalog.filter((t) => haloStocks[t.symbol.replace(/c$/, "")]).map((t) => t.contract_address as Address)),
  ]);
  const nowSec = Math.floor(Date.now() / 1000);
  return catalog
    .map((t): Stock => {
      const ticker = t.symbol.replace(/c$/, "");
      const h = haloStocks[ticker];
      const fromMarket = !t.feed && h?.priceSource === "market";
      const r = t.feed ? reads[t.feed.toLowerCase()] : fromMarket ? mirrorReads[h.feed.toLowerCase()] : undefined;
      const paused = (t.paused_features ?? []).map((i) => PAUSED_FEATURE[i] ?? String(i));
      const stale = !r || nowSec - r.updatedAt > MAX_PRICE_AGE;
      const multiplier = t.multiplier ?? 1;
      const whyNot = !t.feed && !fromMarket
        ? "No live price feed yet"
        : !r
          ? "Price feed unavailable"
          : paused.includes("TRANSFER")
            ? "Transfers paused by the issuer"
            : undefined;
      return {
        address: t.contract_address as Address,
        symbol: t.symbol,
        ticker,
        name: t.name.replace(/\s*\(Coinbase Tokenized Stock\)\s*/i, ""),
        description: t.description,
        icon: `${API}/images/${t.symbol}.png`,
        prospectus: `${API}/prospectus/${t.symbol}.pdf`,
        decimals: t.decimals,
        isin: t.isin,
        adgmIsin: t.adgm_isin,
        firstMint: t.first_mint_date,
        totalSupply: t.total_supply ?? 0,
        multiplier,
        pendingMultiplier: pending[t.contract_address.toLowerCase()],
        paused,
        feed: t.feed as Address | undefined,
        priceSource: t.feed ? "chainlink-nav" : fromMarket ? "market" : undefined,
        price: r?.price,
        underlyingPrice: r ? r.price / multiplier : undefined,
        updatedAt: r?.updatedAt,
        ageSeconds: r ? nowSec - r.updatedAt : undefined,
        prevPrice: r?.prevPrice,
        changePct: r?.prevPrice ? ((r.price - r.prevPrice) / r.prevPrice) * 100 : undefined,
        stale,
        tradable: !whyNot,
        whyNot,
        halo: h ? { token: h.token, feed: h.feed, morpho: Boolean(h.morphoMarketId) } : undefined,
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.halo) - Number(!!a.halo) ||
        Number(b.tradable) - Number(a.tradable) ||
        fame(a.ticker) - fame(b.ticker) ||
        b.totalSupply * (b.price ?? 0) - a.totalSupply * (a.price ?? 0) || // then by value issued on Base
        a.ticker.localeCompare(b.ticker),
    );
}

/** Corporate actions for one stock, newest first (splits, dividends). */
export async function getCorporateActions(symbol: string): Promise<CorporateAction[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 86400 });
  try {
    const r = await getJson<{ corporate_actions?: CorporateAction[] }>(`/corporate-actions?ticker=${encodeURIComponent(symbol)}&page_size=10`);
    const list = r.corporate_actions ?? [];
    // Details carry multiplier_before/after once applied.
    return await Promise.all(
      list.slice(0, 5).map(async (a) => {
        try {
          return await getJson<CorporateAction>(`/corporate-actions/${a.id}`);
        } catch {
          return a;
        }
      }),
    );
  } catch {
    return [];
  }
}

/** ADGM-approved prospectus PDFs for one stock. */
export async function getProspectuses(symbol: string) {
  "use cache";
  cacheLife("days");
  try {
    const r = await getJson<{
      prospectuses?: { ticker: string; isin?: string; documents: { type: string; approval_date: string; url: string }[] }[];
    }>("/prospectuses");
    return r.prospectuses?.find((p) => p.ticker === symbol.toUpperCase())?.documents ?? [];
  } catch {
    return [];
  }
}

/** A corporate action announced but not applied freezes the NAV feed: no new buys or loans. */
export async function corporateActionHold(symbol: string) {
  const actions = await getCorporateActions(symbol);
  return actions.find((a) => a.status === "CORPORATE_ACTION_STATUS_ANNOUNCED");
}

export type NavPoint = { price: number; t: number };

/**
 * Real NAV history for one stock: the last `rounds` Chainlink rounds of its feed on Base mainnet,
 * oldest first. Used by the landing hero's chart. Empty if the feed can't be read.
 */
export async function getNavHistory(symbol: string, rounds = 40): Promise<{ symbol: string; points: NavPoint[] }> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 7200 });
  const t = (await getCatalog()).find((x) => x.symbol === symbol);
  if (!t?.feed) return { symbol, points: [] };
  const feed = t.feed as Address;
  try {
    const [roundId] = await client.readContract({ address: feed, abi: FEED_ABI, functionName: "latestRoundData" });
    const ids = Array.from({ length: rounds }, (_, i) => roundId - BigInt(i)).filter((id) => id > 0n);
    const res = await Promise.all(
      ids.map((id) => client.readContract({ address: feed, abi: FEED_ABI, functionName: "getRoundData", args: [id] }).catch(() => null)),
    );
    const points = res
      .filter((r): r is NonNullable<typeof r> => !!r && r[1] > 0n)
      .map((r) => ({ price: Number(r[1]) / 1e8, t: Number(r[3]) }))
      .sort((a, b) => a.t - b.t);
    return { symbol, points };
  } catch {
    return { symbol, points: [] };
  }
}
