import { connection } from "next/server";
import { getNavHistory, getStocks } from "@/lib/stocks";
import { VoiceChart } from "./voice-chart";

/** Server wrapper: feeds the hero band with NVIDIA's real NAV history from Base mainnet. */
export async function HeroChart() {
  await connection();
  const [hist, stocks] = await Promise.all([
    getNavHistory("NVDAc", 60).catch(() => ({ points: [] })),
    getStocks().catch(() => []),
  ]);
  const nvda = stocks.find((s) => s.symbol === "NVDAc");
  return <VoiceChart points={hist.points} symbol="NVDA" price={nvda?.price ?? hist.points.at(-1)?.price} changePct={nvda?.changePct} />;
}
