// Server-only: mirrors real stock prices onto HALO's Base Sepolia NAV mirror feeds (same logic as
// scripts/mirror-prices.mjs, so a scheduler can run it without anyone's laptop).
//  - Stocks with a Coinbase Chainlink NAV feed (Base mainnet): copy answer + updatedAt from that feed.
//  - The other Coinbase-listed stocks: live exchange price (Yahoo chart quote) × Coinbase multiplier, stamped
//    with the real trade time, pushed in batches through MirrorBatch.
//  - While the US market is closed, the last official close is re-published every 6 h with a fresh timestamp
//    (Chainlink-style heartbeat), so the vault's 26 h staleness guard doesn't block trading over the weekend.
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem";
import { base, baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { dep } from "./chain";

const abi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function push(int256 answer, uint256 updatedAt)",
  "function pushMany(address[] feeds, int256[] answers, uint256[] times) returns (uint256)",
]);
const HEARTBEAT_S = 6 * 3600;
const MAX_CLOSE_AGE_S = 4 * 86400;
const CHUNK = 50;

type Stock = (typeof dep.stocks)[string];

/** NYSE regular session: Mon–Fri 9:30–16:00 New York time. */
export function usMarketOpen(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const mins = Number(p.hour) * 60 + Number(p.minute);
  return !["Sat", "Sun"].includes(p.weekday) && mins >= 570 && mins < 960;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

async function multipliers() {
  const m: Record<string, number> = {};
  let tok = "";
  do {
    const r = (await fetch(`https://api.coinbase.com/v1/tokenized-stocks?page_size=500${tok ? `&page_token=${tok}` : ""}`).then((x) => x.json())) as {
      tokens: { symbol: string; multiplier?: number }[];
      next_page_token?: string;
    };
    for (const t of r.tokens) m[t.symbol.replace(/c$/, "")] = t.multiplier ?? 1;
    tok = r.next_page_token ?? "";
  } while (tok);
  return m;
}

async function quote(ticker: string) {
  const r = (await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker.replace(".", "-")}?interval=1d&range=1d`, {
    headers: { "user-agent": "Mozilla/5.0" },
  })
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null)) as { chart?: { result?: { meta?: { currency?: string; regularMarketPrice?: number; regularMarketTime?: number } }[] } } | null;
  const m = r?.chart?.result?.[0]?.meta;
  return m?.currency === "USD" && m.regularMarketPrice && m.regularMarketPrice > 0 && m.regularMarketTime
    ? { price: m.regularMarketPrice, at: m.regularMarketTime }
    : null;
}

export async function mirrorPrices() {
  const pk = process.env.MIRROR_PRIVATE_KEY as Hex | undefined;
  if (!pk) throw new Error("MIRROR_PRIVATE_KEY missing");
  const sepoliaRpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
  const mainnet = createPublicClient({ chain: base, transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org") });
  const sepolia = createPublicClient({ chain: baseSepolia, transport: http(sepoliaRpc), batch: { multicall: true } });
  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(sepoliaRpc) });
  let nonce = await sepolia.getTransactionCount({ address: account.address, blockTag: "pending" });
  const result = { chainlink: [] as string[], market: 0, heartbeat: 0, noQuote: [] as string[], errors: [] as string[] };

  // 1. Chainlink NAV stocks
  for (const [ticker, s] of Object.entries(dep.stocks).filter(([, s]) => s.mainnetFeed)) {
    try {
      const [, answer, , updatedAt] = await mainnet.readContract({ address: s.mainnetFeed!, abi, functionName: "latestRoundData" });
      const [, , , mirrored] = await sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" });
      if (answer <= 0n || updatedAt <= mirrored) continue;
      await wallet.writeContract({ address: s.feed, abi, functionName: "push", args: [answer, updatedAt], nonce: nonce++ });
      result.chainlink.push(`${ticker} $${(Number(answer) / 1e8).toFixed(2)}`);
    } catch (e) {
      result.errors.push(`${ticker}: ${(e as Error).message.slice(0, 80)}`);
    }
  }

  // 2. Exchange-priced stocks (+ closed-market heartbeat)
  const mirrorBatch = (dep as unknown as { mirrorBatch?: Address }).mirrorBatch;
  const list = Object.entries(dep.stocks).filter(([, s]) => (s as Stock).priceSource === "market");
  if (list.length && mirrorBatch) {
    const [mult, quotes, mirrored] = await Promise.all([
      multipliers(),
      pool(list, 8, ([t]) => quote(t)),
      Promise.all(
        list.map(([, s]) =>
          sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" }).then((r) => r[3]).catch(() => 0n),
        ),
      ),
    ]);
    const now = Math.floor(Date.now() / 1000);
    const closed = !usMarketOpen();
    const up: { feed: Address; answer: bigint; at: bigint }[] = [];
    list.forEach(([t, s], i) => {
      const q = quotes[i];
      if (!q) return void result.noQuote.push(t);
      if (q.at > now + 60) return;
      const answer = BigInt(Math.round(q.price * (mult[t] ?? 1) * 1e8));
      if (BigInt(q.at) > mirrored[i]) {
        up.push({ feed: s.feed, answer, at: BigInt(q.at) });
        result.market++;
      } else if (closed && Number(mirrored[i]) < now - HEARTBEAT_S && now - q.at < MAX_CLOSE_AGE_S) {
        up.push({ feed: s.feed, answer, at: BigInt(now) });
        result.heartbeat++;
      }
    });
    for (let i = 0; i < up.length; i += CHUNK) {
      const c = up.slice(i, i + CHUNK);
      await wallet.writeContract({
        address: mirrorBatch,
        abi,
        functionName: "pushMany",
        args: [c.map((x) => x.feed), c.map((x) => x.answer), c.map((x) => x.at)],
        nonce: nonce++,
      });
    }
  }
  return result;
}

/** Oldest mirrored price among the given stocks (unix seconds), for "is a refresh due?" checks. */
export async function oldestPriceAt(tickers: string[]) {
  const client = createPublicClient({ chain: baseSepolia, transport: http(process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org") });
  const times = await Promise.all(
    tickers
      .filter((t) => dep.stocks[t])
      .map((t) => client.readContract({ address: dep.stocks[t].feed, abi, functionName: "latestRoundData" }).then((r) => Number(r[3]))),
  );
  return times.length ? Math.min(...times) : 0;
}
