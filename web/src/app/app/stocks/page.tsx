import { Suspense } from "react";
import { connection } from "next/server";
import { DotText } from "@/components/dot-text";
import { DISCLAIMER, getCorporateActions, getStocks, type Stock } from "@/lib/stocks";

export const metadata = { title: "HALO · Stocks" };

export default function StocksPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pb-10 pt-6">
      <DotText text="STOCKS" dot={6} gap={2} />
      <p className="mt-3 text-gray-500">
        Coinbase tokenized stocks on Base. Prices are Coinbase&apos;s live Chainlink NAV where it publishes one, otherwise the live
        exchange price × the token&apos;s multiplier (the same formula). HALO trades testnet tokens that track them on Base Sepolia.
      </p>
      <Suspense fallback={<p className="mt-6 font-mono text-xs text-gray-500">Loading live prices…</p>}>
        <StockList />
      </Suspense>
      <p className="mt-8 rounded-2xl bg-blue-50 p-4 text-xs text-gray-500">{DISCLAIMER} Not financial advice.</p>
    </main>
  );
}

async function StockList() {
  await connection(); // live prices: render at request time
  const all = await getStocks();
  const halo = all.filter((s) => s.halo);
  const others = all.filter((s) => !s.halo);
  // Corporate actions are fetched per stock (plus details), so only for the Chainlink-NAV ones.
  const actions = await Promise.all(halo.map((s) => (s.priceSource === "chainlink-nav" ? getCorporateActions(s.symbol) : [])));
  return (
    <>
      <ul className="mt-6 flex flex-col gap-3">
        {halo.map((s, i) => (
          <StockRow key={s.symbol} s={s} action={actions[i].find((a) => a.status === "CORPORATE_ACTION_STATUS_ANNOUNCED")?.description} />
        ))}
      </ul>
      <details className="mt-6">
        <summary className="cursor-pointer font-mono text-xs text-gray-500">
          {others.length} more Coinbase tokenized stocks on Base (not yet on HALO testnet)
        </summary>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {others.slice(0, 300).map((s) => (
            <li key={s.symbol} className="flex items-center gap-2 rounded-xl border border-gray-100 px-3 py-2 text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.icon} alt="" width={18} height={18} className="rounded-full" loading="lazy" />
              <span className="font-mono">{s.symbol}</span>
              <span className="ml-auto text-gray-500">{s.price ? `$${s.price.toFixed(2)}` : "—"}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function StockRow({ s, action }: { s: Stock; action?: string }) {
  const up = (s.changePct ?? 0) >= 0;
  const age = s.ageSeconds !== undefined ? Math.round(s.ageSeconds / 3600) : null;
  return (
    <li className="rounded-3xl border border-gray-100 bg-white p-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.icon} alt="" width={36} height={36} className="rounded-full bg-gray-100" />
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{s.name}</p>
          <p className="font-mono text-xs text-gray-500">{s.symbol}</p>
        </div>
        <div className="ml-auto text-right">
          <p className="font-mono text-ink">{s.price ? `$${s.price.toFixed(2)}` : "—"}</p>
          {s.changePct !== undefined && (
            <p className={`font-mono text-xs ${up ? "text-blue" : "text-danger"}`}>
              {up ? "▲" : "▼"} {Math.abs(s.changePct).toFixed(2)}%
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px]">
        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-blue">
          1 token = {s.multiplier.toFixed(s.multiplier === 1 ? 0 : 4)} share{s.multiplier === 1 ? "" : "s"}
        </span>
        {s.halo?.morpho && <span className="rounded-full bg-blue px-2 py-0.5 text-white">Borrow on Morpho</span>}
        {s.priceSource && (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-500">
            {s.priceSource === "chainlink-nav" ? "Chainlink NAV" : "exchange price × multiplier"}
          </span>
        )}
        {s.stale && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-500">price held{age !== null ? ` ${age}h` : ""}</span>}
        {action && <span className="rounded-full bg-lavender px-2 py-0.5 text-blue">{action} announced</span>}
        {s.pendingMultiplier && (
          <span className="rounded-full bg-lavender px-2 py-0.5 text-blue">
            multiplier → {s.pendingMultiplier.multiplier.toFixed(4)} on {new Date(s.pendingMultiplier.effectiveAt * 1000).toLocaleDateString()}
          </span>
        )}
        {s.paused.length > 0 && <span className="rounded-full bg-danger px-2 py-0.5 text-white">paused: {s.paused.join(", ")}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-gray-500">
        <a className="underline" href={s.prospectus} target="_blank" rel="noreferrer">Prospectus (ADGM) ↗</a>
        <a className="underline" href={`https://basescan.org/token/${s.address}`} target="_blank" rel="noreferrer">Mainnet token ↗</a>
        {s.halo && (
          <a className="underline" href={`https://sepolia.basescan.org/token/${s.halo.token}`} target="_blank" rel="noreferrer">HALO testnet token ↗</a>
        )}
        {s.isin && <span>ISIN {s.isin}</span>}
      </div>
    </li>
  );
}
