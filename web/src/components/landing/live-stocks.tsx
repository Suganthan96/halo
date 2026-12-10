import { connection } from "next/server";
import { getStocks } from "@/lib/stocks";

const FAMOUS = ["AAPL", "NVDA", "TSLA", "MSFT", "AMZN", "GOOGL", "META", "NFLX", "AMD", "PLTR", "KO", "MCD", "UBER", "PYPL", "HOOD"];

/** Live Coinbase NAV ticker + grid of the stocks HALO trades (server component). */
export async function LiveStocks() {
  await connection();
  const all = (await getStocks()).filter((s) => s.halo && s.price);
  // The landing page shows a few names everyone knows; the app lists all of them.
  const stocks = FAMOUS.map((t) => all.find((s) => s.symbol === `${t}c`)).filter((s) => s !== undefined);
  const row = [...stocks, ...stocks];
  return (
    <>
      <div className="relative overflow-hidden border-y border-gray-100 py-3 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        <div className="flex w-max animate-[ticker_40s_linear_infinite] gap-8">
          {row.map((s, i) => (
            <span key={i} className="flex items-center gap-2 font-mono text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.icon} alt="" width={18} height={18} className="rounded-full" />
              <span className="text-ink">{s.symbol}</span>
              <span className="text-gray-500">${s.price!.toFixed(2)}</span>
              {s.changePct !== undefined && (
                <span className={s.changePct >= 0 ? "text-blue" : "text-danger"}>
                  {s.changePct >= 0 ? "▲" : "▼"}
                  {Math.abs(s.changePct).toFixed(2)}%
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
      <ul className="mx-auto mt-10 grid max-w-6xl grid-cols-2 gap-3 px-5 sm:grid-cols-3 lg:grid-cols-5 lg:px-8">
        {stocks.map((s) => (
          <li key={s.symbol} className="rounded-2xl border border-gray-100 p-4 transition-transform hover:-translate-y-0.5">
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.icon} alt="" width={28} height={28} className="rounded-full bg-gray-100" />
              <span className="font-mono text-sm">{s.symbol}</span>
            </div>
            <p className="mt-3 font-mono text-lg text-ink">${s.price!.toFixed(2)}</p>
            <p className="truncate text-xs text-gray-500">{s.name}</p>
            {s.halo?.morpho && <p className="mt-2 inline-block rounded-full bg-blue px-2 py-0.5 font-mono text-[10px] text-white">borrow on Morpho</p>}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center font-mono text-sm">
        <a href="/app/stocks" className="text-blue underline decoration-dotted underline-offset-4 hover:decoration-solid">
          + {all.length - stocks.length} more stocks in the app →
        </a>
      </p>
    </>
  );
}
