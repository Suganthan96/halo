// Owner actions: things only the vault's owner (the user's passkey wallet) can do, so the app sends them as a
// transaction from that wallet after Face ID. Selene's checks here are plain code.
//  - RULES: new limits written to the user's Basename (HaloBasenames.setRules). Tightening applies at once;
//    loosening any limit waits 24 hours (the contract enforces it).
//  - WITHDRAW: USDC from the vault to the owner's wallet (HaloVault.withdraw).
import { encodeFunctionData, type Address, type Hex } from "viem";
import { dep } from "../chain";
import { haloNamesAbi, haloVaultAbi } from "../abi";
import type { VaultState } from "../vault";

export type RuleChanges = {
  max_trade_usd?: number;
  max_daily_usd?: number;
  max_position_pct?: number;
  max_loan_pct?: number;
  passkey_above_usd?: number;
};

export type OwnerAction = {
  kind: "RULES" | "WITHDRAW";
  headline: string;
  /** Selene's line: what changes, and when it takes effect */
  selene: string;
  facts: { label: string; value: string }[];
  call: { to: Address; data: Hex };
};

const KIND_BITS: Record<string, number> = { BUY: 1, SELL: 2, BORROW: 3, REPAY: 4, PROTECT: 5 };
const money = (n: number) => `$${n % 1 ? n.toFixed(2) : n.toFixed(0)}`;

export function rulesAction(state: VaultState, ch: RuleChanges): OwnerAction | { error: string } {
  const cur = state.rules;
  const next = {
    maxTradeUsd: ch.max_trade_usd ?? cur.maxTradeUsd,
    maxDailyUsd: ch.max_daily_usd ?? cur.maxDailyUsd,
    passkeyAboveUsd: ch.passkey_above_usd ?? cur.passkeyAboveUsd,
    maxPositionPct: ch.max_position_pct ?? cur.maxPositionPct,
    maxLtvPct: ch.max_loan_pct ?? cur.maxLtvPct,
  };
  const bad = [
    next.maxTradeUsd <= 0 || next.maxTradeUsd > 1_000_000 ? "max trade must be between $0 and $1,000,000" : "",
    next.maxDailyUsd < next.maxTradeUsd ? "the daily limit can't be below the per-trade limit" : "",
    next.maxPositionPct <= 0 || next.maxPositionPct > 100 ? "max in one stock must be 1–100%" : "",
    next.maxLtvPct < 0 || next.maxLtvPct > 70 ? "max loan must be 0–70% (Morpho liquidates at 77%)" : "",
    next.passkeyAboveUsd < 0 ? "the passkey limit can't be negative" : "",
  ].filter(Boolean);
  if (bad.length) return { error: bad[0] };

  const labels: [keyof typeof next, string, (v: number) => string][] = [
    ["maxTradeUsd", "Max per trade", money],
    ["maxDailyUsd", "Max per day", money],
    ["maxPositionPct", "Max in one stock", (v) => `${v}%`],
    ["maxLtvPct", "Max loan", (v) => `${v}%`],
    ["passkeyAboveUsd", "Face ID above", money],
  ];
  const changed = labels.filter(([k]) => next[k] !== cur[k]);
  if (!changed.length) return { error: "those are already your rules" };
  const looser = changed.some(([k]) => next[k] > cur[k]);
  const facts = changed.map(([k, label, f]) => ({ label, value: `${f(cur[k])} → ${f(next[k])}` }));
  const allowedKinds = cur.allowed.reduce((a, k) => a | (1 << (KIND_BITS[k] ?? 0)), 0);
  const data = encodeFunctionData({
    abi: haloNamesAbi,
    functionName: "setRules",
    args: [
      state.node,
      {
        maxTradeUsd: BigInt(Math.round(next.maxTradeUsd * 1e6)),
        maxDailyUsd: BigInt(Math.round(next.maxDailyUsd * 1e6)),
        passkeyAboveUsd: BigInt(Math.round(next.passkeyAboveUsd * 1e6)),
        maxPositionBps: Math.round(next.maxPositionPct * 100),
        maxLtvBps: Math.round(next.maxLtvPct * 100),
        allowedKinds,
      },
    ],
  });
  const what = facts.map((f) => `${f.label.toLowerCase()} ${f.value.replace("→", "to")}`).join(", ");
  return {
    kind: "RULES",
    headline: `RULES ${changed.map(([, l]) => l.split(" ").pop()).join(" ")}`.toUpperCase().slice(0, 24),
    selene: looser
      ? `That raises a limit (${what}), so for your safety it takes effect in 24 hours. Approve with Face ID to queue it on your Basename.`
      : `That makes your rules stricter (${what}), so it applies right away. Approve with Face ID to write it to your Basename.`,
    facts: [...facts, { label: "Takes effect", value: looser ? "in 24 hours" : "immediately" }],
    call: { to: dep.names, data },
  };
}

export function withdrawAction(state: VaultState, amountUsd: number | "all"): OwnerAction | { error: string } {
  const amt = amountUsd === "all" ? state.usdc : amountUsd;
  if (!(amt > 0)) return { error: "there's no cash to withdraw" };
  if (amt > state.usdc + 1e-9) return { error: `you only have ${money(state.usdc)} of cash in the vault` };
  const raw = amountUsd === "all" ? BigInt(Math.floor(state.usdc * 1e6)) : BigInt(Math.round(amt * 1e6));
  return {
    kind: "WITHDRAW",
    headline: `WITHDRAW ${money(Number(raw) / 1e6)}`,
    selene: `That sends ${money(Number(raw) / 1e6)} of USDC from your vault to your own wallet. Only you can do this, so approve with Face ID.`,
    facts: [
      { label: "Amount", value: `${money(Number(raw) / 1e6)} USDC` },
      { label: "To", value: `${state.owner.slice(0, 6)}…${state.owner.slice(-4)} (your wallet)` },
    ],
    call: {
      to: state.address,
      data: encodeFunctionData({ abi: haloVaultAbi, functionName: "withdraw", args: [dep.usdc, raw, state.owner] }),
    },
  };
}
