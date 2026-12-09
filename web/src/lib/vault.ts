// Server-only: reads a HALO vault's full state from Base Sepolia in one multicall round.
import { erc20Abi, type Address, type Hex } from "viem";
import { client, dep, TICKERS } from "./chain";
import { haloNamesAbi, haloVaultAbi, morphoAbi, stockMarketAbi } from "./abi";

export type Holding = {
  ticker: string;
  token: Address;
  price: number; // USD
  updatedAt: number; // unix seconds (mirrored mainnet time)
  fresh: boolean;
  units: number; // free units in the vault
  collateral: number; // units posted on Morpho
  value: number; // USD of units + collateral
  debt: number; // USDC owed on this stock's Morpho market
  ltv: number; // 0..1
  hasLoanMarket: boolean;
  loanLiquidity: number; // USDC available to borrow on the Morpho market
};

export type Rules = {
  maxTradeUsd: number;
  maxDailyUsd: number;
  passkeyAboveUsd: number;
  maxPositionPct: number;
  maxLtvPct: number;
  allowed: string[];
};

export type VaultState = {
  address: Address;
  node: Hex;
  name: string;
  owner: Address;
  usdc: number;
  holdings: Holding[];
  total: number; // gross: usdc + stocks + collateral
  debt: number;
  net: number;
  rules: Rules;
  spentToday: number;
  dailyLeft: number;
  nonce: bigint;
  paused: boolean;
  approvalKey: Address;
  decisions: number;
  marketUsdc: number; // USDC the market holds to pay sellers
};

export const MAX_PRICE_AGE = 26 * 3600;
const KIND_NAMES = ["", "BUY", "SELL", "BORROW", "REPAY", "PROTECT"];

export async function readPrices() {
  const now = Math.floor(Date.now() / 1000);
  const rows = await Promise.all(
    TICKERS.map(async (t) => {
      const s = dep.stocks[t];
      const [, answer, , updatedAt] = (await client.readContract({
        address: s.feed,
        abi: [
          {
            type: "function",
            name: "latestRoundData",
            stateMutability: "view",
            inputs: [],
            outputs: [
              { type: "uint80" },
              { type: "int256" },
              { type: "uint256" },
              { type: "uint256" },
              { type: "uint80" },
            ],
          },
        ] as const,
        functionName: "latestRoundData",
      })) as readonly [bigint, bigint, bigint, bigint, bigint];
      const price = Number(answer) / 1e8;
      return {
        ticker: t,
        token: s.token,
        price,
        updatedAt: Number(updatedAt),
        fresh: answer > 0n && now - Number(updatedAt) <= MAX_PRICE_AGE,
        hasLoanMarket: Boolean(s.morphoMarketId),
      };
    }),
  );
  return rows;
}

export async function readVault(vault: Address): Promise<VaultState> {
  const v = { address: vault, abi: haloVaultAbi } as const;
  const [node, nonce, prices, usdcRaw, marketUsdcRaw, day] = await Promise.all([
    client.readContract({ ...v, functionName: "node" }),
    client.readContract({ ...v, functionName: "nonce" }),
    readPrices(),
    client.readContract({ address: dep.usdc, abi: erc20Abi, functionName: "balanceOf", args: [vault] }),
    client.readContract({ address: dep.usdc, abi: erc20Abi, functionName: "balanceOf", args: [dep.market] }),
    client.readContract({ ...v, functionName: "today" }),
  ]);
  const n = { address: dep.names, abi: haloNamesAbi } as const;
  const [name, owner, rules, agents, paused, decisions, spent] = await Promise.all([
    client.readContract({ ...n, functionName: "name", args: [node] }),
    client.readContract({ ...n, functionName: "owner", args: [node] }),
    client.readContract({ ...n, functionName: "rules", args: [node] }),
    client.readContract({ ...n, functionName: "agents", args: [node] }),
    client.readContract({ ...n, functionName: "paused", args: [node] }),
    client.readContract({ ...n, functionName: "decisionCount", args: [node] }),
    client.readContract({ ...v, functionName: "spentOnDay", args: [day] }),
  ]);

  const holdings: Holding[] = await Promise.all(
    prices.map(async (p) => {
      const s = dep.stocks[p.ticker];
      const [unitsRaw, collRaw, debtRaw] = await Promise.all([
        client.readContract({ address: p.token, abi: erc20Abi, functionName: "balanceOf", args: [vault] }),
        client.readContract({ ...v, functionName: "collateralOf", args: [p.token] }),
        client.readContract({ ...v, functionName: "debtOf", args: [p.token] }),
      ]);
      let loanLiquidity = 0;
      if (s.morphoMarketId) {
        const m = (await client.readContract({
          address: dep.morpho,
          abi: morphoAbi,
          functionName: "market",
          args: [s.morphoMarketId],
        })) as readonly bigint[];
        loanLiquidity = Number(m[0] - m[2]) / 1e6;
      }
      const units = Number(unitsRaw) / 1e8;
      const collateral = Number(collRaw) / 1e8;
      const debt = Number(debtRaw) / 1e6;
      const collValue = collateral * p.price;
      return {
        ...p,
        units,
        collateral,
        value: (units + collateral) * p.price,
        debt,
        ltv: collValue > 0 ? debt / collValue : debt > 0 ? Infinity : 0,
        loanLiquidity,
      };
    }),
  );

  const usdc = Number(usdcRaw) / 1e6;
  const total = usdc + holdings.reduce((a, h) => a + h.value, 0);
  const debt = holdings.reduce((a, h) => a + h.debt, 0);
  const r = rules as {
    maxTradeUsd: bigint;
    maxDailyUsd: bigint;
    passkeyAboveUsd: bigint;
    maxPositionBps: number;
    maxLtvBps: number;
    allowedKinds: number;
  };
  const maxDaily = Number(r.maxDailyUsd) / 1e6;
  const spentToday = Number(spent) / 1e6;
  return {
    address: vault,
    node,
    name,
    owner,
    usdc,
    holdings,
    total,
    debt,
    net: total - debt,
    rules: {
      maxTradeUsd: Number(r.maxTradeUsd) / 1e6,
      maxDailyUsd: maxDaily,
      passkeyAboveUsd: Number(r.passkeyAboveUsd) / 1e6,
      maxPositionPct: r.maxPositionBps / 100,
      maxLtvPct: r.maxLtvBps / 100,
      allowed: KIND_NAMES.filter((k, i) => i > 0 && (r.allowedKinds & (1 << i)) !== 0),
    },
    spentToday,
    dailyLeft: Math.max(0, maxDaily - spentToday),
    nonce,
    paused,
    approvalKey: (agents as { approvalKey: Address }).approvalKey,
    decisions: Number(decisions),
    marketUsdc: Number(marketUsdcRaw) / 1e6,
  };
}

/** Quote at the market's spread (0.30%). */
export const ASK = 1.003;
export const BID = 0.997;

// silence unused import lint for stockMarketAbi (kept for callers that quote on-chain)
export { stockMarketAbi };
