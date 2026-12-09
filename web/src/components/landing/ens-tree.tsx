import { connection } from "next/server";
import { readDecisions } from "@/lib/decisions";
import Link from "next/link";
import { Reveal } from "./reveal";
import { nameHref } from "@/lib/names-href";

// The demo vault from the live run on Base Sepolia; set after the first Basenames decision.
const DEMO_VAULT = "0xC9d6FC6AaefE89f54eD0B76e902504dFcD0FcC8f"; // halo-demo.basetest.eth
const short = (a: string) => (a && a !== "0x0000000000000000000000000000000000000000" ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

/** Draws a real decision Basename (n.calliope.basetest.eth), read from Base Sepolia at request time. */
export async function EnsTree() {
  await connection();
  const { decisions } = await readDecisions(DEMO_VAULT, 25).catch(() => ({ decisions: [] }));
  const d = decisions.at(-1); // d1, the first decision
  if (!d) return <p className="text-center font-mono text-xs text-gray-500">Couldn’t reach Base Sepolia right now.</p>;
  // One Basename per decision; each step is a text record on it, written by the vault with the trade.
  const nodes = [
    { name: "halo.calliope", text: `Calliope proposed: “${d.calliope}”`, addr: short(d.agents.calliope) },
    { name: "halo.verdict · halo.selene", text: `Selene: ${d.verdict} · “${d.selene}”`, addr: short(d.agents.selene) },
    { name: "halo.approval", text: `You approved by ${d.approval}`, addr: short(d.agents.you) },
    { name: "halo.result · halo.txhash", text: d.result, addr: "", tx: d.txhash },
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
              <p className="break-all text-blue">{n.name}</p>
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
