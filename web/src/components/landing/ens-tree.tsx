import { connection } from "next/server";
import { readDecisions } from "@/lib/decisions";
import Link from "next/link";
import { Reveal } from "./reveal";
import { nameHref } from "@/lib/names-href";

// The demo vault from the live run on Base Sepolia (demo7612.halo.eth).
const DEMO_VAULT = "0x9706B4aDDb05867E9ecC499dAd909C8B8D117562";
const short = (a: string) => (a && a !== "0x0000000000000000000000000000000000000000" ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

/** Draws a real decision record, read from HaloNames on Base Sepolia at request time. */
export async function EnsTree() {
  await connection();
  const { decisions } = await readDecisions(DEMO_VAULT, 25).catch(() => ({ decisions: [] }));
  const d = decisions.at(-1); // d1, the first decision
  if (!d) return <p className="text-center font-mono text-xs text-gray-500">Couldn’t reach Base Sepolia right now.</p>;
  const nodes = [
    { name: `calliope.${d.name}`, text: `“${d.calliope}”`, addr: short(d.agents.calliope) },
    { name: `selene.${d.name}`, text: `${d.verdict} · “${d.selene}”`, addr: short(d.agents.selene) },
    { name: `you.${d.name}`, text: `approved by ${d.approval}`, addr: short(d.agents.you) },
    { name: `tx.${d.name}`, text: d.result, addr: "", tx: d.txhash },
  ];
  return (
    <div className="mx-auto max-w-3xl font-mono text-sm">
      <Reveal>
        <div className="inline-block rounded-2xl bg-blue px-4 py-3 text-white">
          <Link href={nameHref(d.name)} className="underline">{d.name}</Link> <span className="opacity-70">· {d.headline}</span>
        </div>
      </Reveal>
      <div className="ml-6 border-l-2 border-blue pl-6 pt-2">
        {nodes.map((n, i) => (
          <Reveal key={n.name} delay={150 * (i + 1)}>
            <div className="relative mt-4 rounded-2xl border border-gray-100 bg-white px-4 py-3 before:absolute before:-left-6 before:top-1/2 before:h-0.5 before:w-6 before:bg-blue">
              <Link href={nameHref(n.name)} className="block break-all text-blue underline">{n.name}</Link>
              <p className="mt-1 font-sans text-ink">{n.text}</p>
              {n.addr && <p className="mt-1 text-[11px] text-gray-500">addr {n.addr}</p>}
              {n.tx && (
                <a href={`https://sepolia.basescan.org/tx/${n.tx}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[11px] text-blue underline">
                  view transaction ↗
                </a>
              )}
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
