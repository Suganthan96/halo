// Server-only: Selene's loan alerts for one vault. Shared by the in-app voice alerts
// (/api/alerts) and the push alerts sent while the app is closed (/api/cron/alerts).
import { parseAbiItem, type Address } from "viem";
import { client, dep } from "./chain";
import { readVault } from "./vault";

const LIQUIDATE = parseAbiItem(
  "event Liquidate(bytes32 indexed id, address indexed caller, address indexed borrower, uint256 repaidAssets, uint256 repaidShares, uint256 seizedAssets, uint256 badDebtAssets, uint256 badDebtShares)",
);

export type Alert = { id: string; level: "info" | "warn" | "danger"; text: string; ticker?: string };

/** Real Morpho Liquidate events since `fromBlock`, plus LTV warnings against Morpho's 77% line. */
export async function vaultAlerts(vault: Address, fromBlock?: bigint) {
  const latest = await client.getBlockNumber();
  // Public Base Sepolia RPC caps eth_getLogs at 200 blocks; keep the window inside that.
  let from = fromBlock ?? latest - 199n;
  if (latest - from > 199n) from = latest - 199n;
  const state = await readVault(vault);
  const lltv = dep.lltv / 1e18;
  const alerts: Alert[] = [];

  const logs = await client
    .getLogs({ address: dep.morpho, event: LIQUIDATE, args: { borrower: vault }, fromBlock: from, toBlock: latest })
    .catch(() => []);
  for (const l of logs) {
    const h = state.holdings.find((x) => dep.stocks[x.ticker].morphoMarketId?.toLowerCase() === l.args.id?.toLowerCase());
    const repaid = Number(l.args.repaidAssets ?? 0n) / 1e6;
    const seized = Number(l.args.seizedAssets ?? 0n) / 1e8;
    alerts.push({
      id: `liq-${l.transactionHash}`,
      level: "danger",
      ticker: h?.ticker,
      text: `Alert. Your ${h?.ticker ?? "stock"} loan was liquidated on Morpho: ${seized.toFixed(4)} shares were taken to repay ${repaid.toFixed(2)} dollars.`,
    });
  }
  for (const h of state.holdings) {
    if (h.debt <= 0 || !Number.isFinite(h.ltv)) continue;
    const pct = Math.round(h.ltv * 100);
    if (h.ltv >= lltv) {
      alerts.push({ id: `ltv-${h.ticker}-liq`, level: "danger", ticker: h.ticker, text: `Warning. Your ${h.ticker} loan is at ${pct} percent, past the ${Math.round(lltv * 100)} percent liquidation line. Say "protect my loan" now.` });
    } else if (h.ltv >= lltv - 0.12) {
      alerts.push({ id: `ltv-${h.ticker}-${Math.floor(pct / 5)}`, level: "warn", ticker: h.ticker, text: `Heads up. Your ${h.ticker} loan is at ${pct} percent. Liquidation starts at ${Math.round(lltv * 100)}. I can sell a little to protect it.` });
    }
  }
  return { alerts, block: latest, name: state.name };
}
