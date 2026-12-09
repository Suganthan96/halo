// Selene's checklist, in code. The model explains and may be stricter; it can never loosen these numbers.
import type { Address } from "viem";
import { ASK, BID, type Holding, type VaultState } from "../vault";
import { dep, KIND, type KindName } from "../chain";
import { marketStatus } from "../market";

export type Intent = {
  action: KindName | "NONE";
  ticker?: string;
  amount_usd?: number;
};

export type Check = { id: string; label: string; ok: boolean; detail: string };

export type PlanDraft = {
  kind: number;
  stock: Address;
  amount: string; // bigint as string (USDC 6 dec or stock 8 dec)
  minOut: string;
  collateral: string;
};

export type CheckResult = {
  kind: KindName;
  ticker: string;
  requestedUsd: number;
  allowedUsd: number; // the most the rules allow right now
  usd: number; // amount after clamping
  checks: Check[];
  blockers: string[];
  facts: { label: string; value: string }[];
  needsPasskey: boolean;
  headline: string;
  plan?: PlanDraft;
};

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const usd = (x: number) => `$${x.toFixed(2)}`;
const units = (x: number) => BigInt(Math.floor(x * 1e8));
const cents = (x: number) => BigInt(Math.floor(x * 1e6));

export function findHolding(state: VaultState, ticker?: string): Holding | undefined {
  if (!ticker) return undefined;
  const t = ticker.toUpperCase().replace(/C$/, "");
  return state.holdings.find((h) => h.ticker === t);
}

export function runChecks(state: VaultState, intent: Intent, extra: { hold?: string } = {}): CheckResult | null {
  if (intent.action === "NONE") return null;
  const kind = intent.action;
  let h = findHolding(state, intent.ticker);
  if (!h && (kind === "REPAY" || kind === "PROTECT")) {
    h = [...state.holdings].sort((a, b) => b.debt - a.debt)[0];
  }
  const checks: Check[] = [];
  const blockers: string[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) => {
    checks.push({ id, label, ok, detail });
    if (!ok) blockers.push(detail);
  };
  const requested = Math.max(0, intent.amount_usd ?? 0);
  const r = state.rules;
  const market = marketStatus();

  if (!h) {
    add("stock", "Stock", false, `I don't know the stock "${intent.ticker ?? ""}".`);
    return {
      kind,
      ticker: intent.ticker ?? "?",
      requestedUsd: requested,
      allowedUsd: 0,
      usd: 0,
      checks,
      blockers,
      facts: [],
      needsPasskey: false,
      headline: `${kind} ?`,
    };
  }

  add("paused", "Vault active", !state.paused, state.paused ? "Your vault is paused." : "Vault is active.");
  add("allowed", "Action allowed", r.allowed.includes(kind), `${kind} ${r.allowed.includes(kind) ? "is" : "is not"} allowed by your rules.`);
  add(
    "price",
    "Fresh price",
    h.fresh,
    h.fresh
      ? `${h.ticker} price $${h.price.toFixed(2)}, updated ${ago(h.updatedAt)}.`
      : `${h.ticker} price is stale (${ago(h.updatedAt)}).`,
  );

  if (extra.hold) {
    // A freeze shows up as a stale price (blocked above); an announcement alone is information.
    checks.push({
      id: "corpaction",
      label: "Corporate action",
      ok: true,
      detail: `${h.ticker} has a ${extra.hold} announced. When it applies, the share multiplier changes; no cash moves.`,
    });
  }

  let allowed = 0;
  let amount = 0;
  let plan: PlanDraft | undefined;
  const facts: CheckResult["facts"] = [];
  const weight = (value: number) => (state.total > 0 ? value / state.total : 0);

  if (kind === "BUY") {
    const room = Math.max(0, (r.maxPositionPct / 100) * state.total - h.value);
    allowed = Math.min(r.maxTradeUsd, state.dailyLeft, state.usdc, room);
    amount = Math.min(requested || allowed, allowed);
    add("cash", "Enough cash", state.usdc >= 0.01, `You have ${usd(state.usdc)} USDC.`);
    add("position", "Position limit", room >= 0.01, `${h.ticker} can grow by ${usd(room)} before ${r.maxPositionPct}% of your portfolio.`);
    add("daily", "Daily limit", state.dailyLeft >= 0.01, `${usd(state.dailyLeft)} left today of ${usd(r.maxDailyUsd)}.`);
    const out = amount / (h.price * ASK);
    plan = { kind: KIND.BUY, stock: h.token, amount: cents(amount).toString(), minOut: units(out * 0.99).toString(), collateral: "0" };
    facts.push({ label: `${h.ticker} weight`, value: `${pct(weight(h.value))} → ${pct(weight(h.value + amount))}` });
    facts.push({ label: "You get", value: `≈ ${out.toFixed(5)} ${h.ticker}c` });
  } else if (kind === "SELL") {
    const maxUsd = h.units * h.price * BID;
    allowed = maxUsd;
    amount = Math.min(requested || maxUsd, maxUsd);
    add("holding", "You hold it", h.units > 0, h.units > 0 ? `You hold ${h.units.toFixed(5)} ${h.ticker} free.` : `No free ${h.ticker} to sell.`);
    add("liquidity", "Market can pay", state.marketUsdc >= amount, `Market has ${usd(state.marketUsdc)} to pay sellers.`);
    const u = Math.min(h.units, amount / (h.price * BID));
    plan = { kind: KIND.SELL, stock: h.token, amount: units(u).toString(), minOut: cents(amount * 0.99).toString(), collateral: "0" };
    facts.push({ label: `${h.ticker} weight`, value: `${pct(weight(h.value))} → ${pct(weight(h.value - amount))}` });
  } else if (kind === "BORROW") {
    add("loanmarket", "Morpho market", h.hasLoanMarket, h.hasLoanMarket ? `Morpho has a ${h.ticker}/USDC market.` : `There is no Morpho market for ${h.ticker}.`);
    const collValueAfter = (h.collateral + h.units) * h.price;
    const byLtv = Math.max(0, (r.maxLtvPct / 100) * collValueAfter - h.debt);
    allowed = Math.min(byLtv, r.maxTradeUsd, state.dailyLeft, h.loanLiquidity);
    amount = Math.min(requested || allowed, allowed);
    add("collateral", "Collateral", collValueAfter > 0, `${usd(collValueAfter)} of ${h.ticker} as collateral.`);
    add("ltv", "Loan limit", byLtv >= 0.01, `Up to ${usd(byLtv)} keeps the loan under your ${r.maxLtvPct}% limit.`);
    add("liquidity", "Pool liquidity", h.loanLiquidity >= amount && h.loanLiquidity > 0, `Morpho market has ${usd(h.loanLiquidity)} to lend.`);
    add("daily", "Daily limit", state.dailyLeft >= 0.01, `${usd(state.dailyLeft)} left today.`);
    const ltvAfter = collValueAfter > 0 ? (h.debt + amount) / collValueAfter : 0;
    plan = { kind: KIND.BORROW, stock: h.token, amount: cents(amount).toString(), minOut: "0", collateral: units(h.units).toString() };
    facts.push({ label: "Loan level", value: `${pct(h.ltv === Infinity ? 0 : h.ltv)} → ${pct(ltvAfter)}` });
    facts.push({ label: "If stocks fall 20%", value: `loan ${pct(ltvAfter / 0.8)} (liquidation ${pct(dep.lltv / 1e18)})` });
  } else if (kind === "REPAY") {
    allowed = Math.min(h.debt, state.usdc);
    amount = Math.min(requested || allowed, allowed);
    add("debt", "Has a loan", h.debt > 0, h.debt > 0 ? `${usd(h.debt)} owed on ${h.ticker}.` : "There is no loan to repay.");
    add("cash", "Enough cash", state.usdc > 0, `You have ${usd(state.usdc)} USDC.`);
    // When clearing the loan, send a little extra so the vault repays by shares (no dust).
    const send = amount >= h.debt - 0.005 ? Math.min(state.usdc, h.debt * 1.001 + 0.01) : amount;
    plan = { kind: KIND.REPAY, stock: h.token, amount: cents(send).toString(), minOut: "0", collateral: "0" };
    const collV = h.collateral * h.price;
    facts.push({ label: "Loan", value: `${usd(h.debt)} → ${usd(Math.max(0, h.debt - amount))}` });
    if (collV > 0) facts.push({ label: "Loan level", value: `${pct(h.ltv)} → ${pct(Math.max(0, h.debt - amount) / collV)}` });
  } else if (kind === "PROTECT") {
    const target = 0.3;
    const P = h.price;
    const x = Math.max(0, (h.debt - target * h.collateral * P) / (P * BID - target * P));
    const u = Math.min(h.collateral, requested ? requested / (P * BID) : x);
    amount = u * P * BID;
    allowed = h.collateral * P * BID;
    add("debt", "Has a loan", h.debt > 0, h.debt > 0 ? `${usd(h.debt)} owed, loan level ${pct(h.ltv)}.` : "There is no loan to protect.");
    plan = { kind: KIND.PROTECT, stock: h.token, amount: units(u).toString(), minOut: cents(amount * 0.99).toString(), collateral: "0" };
    const debtAfter = Math.max(0, h.debt - amount);
    const collAfter = (h.collateral - u) * P;
    facts.push({ label: "Loan level", value: `${pct(h.ltv)} → ${pct(collAfter > 0 ? debtAfter / collAfter : 0)}` });
    facts.push({ label: "Sells", value: `${u.toFixed(5)} ${h.ticker}c` });
  }

  if (requested > 0 && amount < requested - 0.005 && kind !== "PROTECT") {
    checks.push({ id: "clamp", label: "Amount", ok: true, detail: `Your rules allow ${usd(allowed)}, not ${usd(requested)}.` });
  }
  if (amount < 0.01) add("amount", "Amount", false, "The amount comes to nothing after your limits.");
  if (!market.open) {
    checks.push({
      id: "market",
      label: "US market",
      ok: true,
      detail: "The US market is closed, so the price is the last official NAV.",
    });
  }

  const needsPasskey = kind !== "REPAY" && amount > r.passkeyAboveUsd;
  const money = (x: number) => (x < 10 ? x.toFixed(2) : x.toFixed(0));
  const head =
    kind === "SELL" || kind === "PROTECT"
      ? `${kind} $${money(amount)} ${h.ticker}c`
      : kind === "BORROW"
        ? `BORROW $${money(amount)}`
        : kind === "REPAY"
          ? `REPAY $${money(amount)}`
          : `BUY $${money(amount)} ${h.ticker}c`;

  return {
    kind,
    ticker: h.ticker,
    requestedUsd: requested,
    allowedUsd: Math.max(0, allowed),
    usd: Math.max(0, amount),
    checks,
    blockers,
    facts,
    needsPasskey,
    headline: head,
    plan,
  };
}

function ago(ts: number) {
  const s = Math.floor(Date.now() / 1000) - ts;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}
