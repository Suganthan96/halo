// Mirrors real stock prices onto HALO's Base Sepolia NAV mirror feeds.
//  - Stocks with a Coinbase Chainlink NAV feed (Base mainnet): copy answer + updatedAt from that feed.
//  - Stocks Coinbase lists but publishes no NAV for: the live exchange price (Nasdaq/NYSE, via Yahoo Finance
//    chart quotes) × the token's Coinbase multiplier (shares per token), stamped with the real trade time.
//    That is the same formula as Coinbase's NAV. Pushed in batches through MirrorBatch.
// Usage: node --env-file=.env.local scripts/mirror-prices.mjs [--loop]
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { base, baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const dep = JSON.parse(readFileSync(new URL("../src/lib/deployments.json", import.meta.url)));
const abi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function push(int256 answer, uint256 updatedAt)",
  "function pushMany(address[] feeds, int256[] answers, uint256[] times) returns (uint256)",
]);
const sepoliaRpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
const mainnet = createPublicClient({ chain: base, transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org") });
const sepolia = createPublicClient({ chain: baseSepolia, transport: http(sepoliaRpc), batch: { multicall: true } });
const account = privateKeyToAccount(process.env.MIRROR_PRIVATE_KEY);
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(sepoliaRpc) });
const CHUNK = 50; // feeds per MirrorBatch tx

async function pool(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

/** Coinbase multipliers (shares per token) for every listed token, by ticker. */
async function multipliers() {
  const m = {};
  let tok = "";
  do {
    const r = await fetch(`https://api.coinbase.com/v1/tokenized-stocks?page_size=500${tok ? `&page_token=${tok}` : ""}`).then((x) => x.json());
    for (const t of r.tokens) m[t.symbol.replace(/c$/, "")] = t.multiplier ?? 1;
    tok = r.next_page_token;
  } while (tok);
  return m;
}

async function quote(ticker) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker.replace(".", "-")}?interval=1d&range=1d`, {
    headers: { "user-agent": "Mozilla/5.0" },
  }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  const m = r?.chart?.result?.[0]?.meta;
  return m?.currency === "USD" && m.regularMarketPrice > 0 && m.regularMarketTime ? { price: m.regularMarketPrice, at: m.regularMarketTime } : null;
}

async function chainlink() {
  let nonce = await sepolia.getTransactionCount({ address: account.address, blockTag: "pending" });
  const hashes = [];
  for (const [ticker, s] of Object.entries(dep.stocks).filter(([, s]) => s.mainnetFeed)) {
    const [, answer, , updatedAt] = await mainnet.readContract({ address: s.mainnetFeed, abi, functionName: "latestRoundData" });
    const [, , , mirrored] = await sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" });
    if (answer <= 0n || updatedAt <= mirrored) continue;
    hashes.push(await wallet.writeContract({ address: s.feed, abi, functionName: "push", args: [answer, updatedAt], nonce: nonce++ }));
    console.log(`${ticker.padEnd(5)} $${(Number(answer) / 1e8).toFixed(2)} (Chainlink NAV)`);
  }
  for (const h of hashes) await sepolia.waitForTransactionReceipt({ hash: h });
}

async function market() {
  const list = Object.entries(dep.stocks).filter(([, s]) => s.priceSource === "market");
  if (!list.length || !dep.mirrorBatch) return;
  const [mult, quotes, mirrored] = await Promise.all([
    multipliers(),
    pool(list, 8, ([t]) => quote(t)),
    Promise.all(list.map(([, s]) => sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" }).then((r) => r[3]).catch(() => 0n))),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const up = [];
  list.forEach(([t, s], i) => {
    const q = quotes[i];
    if (!q || BigInt(q.at) <= mirrored[i] || q.at > now + 60) return;
    const nav = q.price * (mult[t] ?? 1);
    up.push({ t, feed: s.feed, answer: BigInt(Math.round(nav * 1e8)), at: BigInt(q.at) });
  });
  const missing = list.filter((_, i) => !quotes[i]).map(([t]) => t);
  if (missing.length) console.log(`no quote: ${missing.join(" ")}`);
  for (let i = 0; i < up.length; i += CHUNK) {
    const c = up.slice(i, i + CHUNK);
    const hash = await wallet.writeContract({
      address: dep.mirrorBatch, abi, functionName: "pushMany",
      args: [c.map((x) => x.feed), c.map((x) => x.answer), c.map((x) => x.at)],
    });
    await sepolia.waitForTransactionReceipt({ hash });
  }
  console.log(`market prices: ${up.length}/${list.length} updated${up.length ? ` (e.g. ${up[0].t} $${(Number(up[0].answer) / 1e8).toFixed(2)})` : ""}`);
}

async function once() {
  await chainlink().catch((e) => console.error("chainlink:", e.shortMessage ?? e.message));
  await market().catch((e) => console.error("market:", e.shortMessage ?? e.message));
}

await once();
if (process.argv.includes("--loop")) setInterval(() => once().catch(console.error), 5 * 60_000);
