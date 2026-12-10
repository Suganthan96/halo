// Server-only: Selene's morning briefing (at the US open) and closing summary, from the vault's real state.
import type { Address } from "viem";
import { readVault } from "./vault";

const money = (n: number) => (Math.abs(n) < 10 ? `$${n.toFixed(2)}` : `$${n.toFixed(0)}`);

export async function briefing(vault: Address, kind: "open" | "close", openValue?: number) {
  const s = await readVault(vault);
  const held = s.holdings.filter((h) => h.value > 0.005).sort((a, b) => b.value - a.value);
  const top = held.slice(0, 3).map((h) => `${h.ticker} ${money(h.value)}`).join(", ");
  const loan = s.debt >= 0.005 ? ` Loan ${money(s.debt)}.` : "";
  if (kind === "open") {
    return {
      title: "Selene · good morning, the market is open",
      body: `${s.name}: ${money(s.net)} net, ${held.length} stock${held.length === 1 ? "" : "s"}${top ? ` (${top})` : ""}, ${money(s.usdc)} cash.${loan} Daily limit left: ${money(s.dailyLeft)}.`,
      value: s.net,
    };
  }
  const change = openValue !== undefined ? s.net - openValue : undefined;
  const pct = change !== undefined && openValue ? ` (${change >= 0 ? "+" : ""}${((change / openValue) * 100).toFixed(1)}%)` : "";
  const next = new Date().getUTCDay() === 5 ? "Monday's open" : "tomorrow's open";
  return {
    title: "Selene · the market just closed",
    body: `${s.name} ends the day at ${money(s.net)}${change !== undefined ? `, ${change >= 0 ? "up" : "down"} ${money(Math.abs(change))}${pct} since the open` : ""}.${loan} Prices hold at the close until ${next}.`,
    value: s.net,
  };
}
