import { notFound } from "next/navigation";
import Link from "next/link";
import { DotText } from "@/components/dot-text";
import { ERC8004, readAgent } from "@/lib/erc8004";
import { BackToHalo } from "@/components/back-to-halo";

export function generateStaticParams() {
  return Object.keys(ERC8004.agents).map((agent) => ({ agent }));
}

const scan = "https://sepolia.basescan.org";

export async function generateMetadata({ params }: { params: Promise<{ agent: string }> }) {
  const { agent } = await params;
  return { title: `${agent[0]?.toUpperCase()}${agent.slice(1)} · ERC-8004 agent · HALO` };
}

/** The agent's ERC-8004 identity, read live from the official IdentityRegistry on Base Sepolia. */
export default async function AgentPage({ params }: { params: Promise<{ agent: string }> }) {
  const { agent } = await params;
  const a = await readAgent(agent.toLowerCase());
  if (!a) notFound();
  const r = a.registration;
  const blue = a.key === "calliope";
  const rows: [string, React.ReactNode][] = [
    ["Standard", <a key="s" className="underline" href="https://eips.ethereum.org/EIPS/eip-8004" target="_blank" rel="noreferrer">ERC-8004 Trustless Agents</a>],
    ["File type", <code key="t">{r.type.split("#")[1] ?? r.type}</code>],
    ["Agent ID", <span key="i">#{a.agentId}</span>],
    ["Registry", <a key="r" className="underline" href={`${scan}/address/${a.registry}`} target="_blank" rel="noreferrer">{a.registry}</a>],
    ["Global ID", <code key="g" className="break-all">{r.registrations[0]?.agentRegistry}#{a.agentId}</code>],
    ["Owner", <a key="o" className="underline" href={`${scan}/address/${a.owner}`} target="_blank" rel="noreferrer">{a.owner}</a>],
    ["Agent wallet", a.wallet ? <code key="w">{a.wallet}</code> : "—"],
    ["Identity", <Link key="n" className="underline" href={`/names/${a.key}.basetest.eth`}>{a.key}.basetest.eth</Link>],
    ["Base profile", <a key="b" className="underline" href={`https://www.base.org/name/${a.key}.basetest.eth`} target="_blank" rel="noreferrer">base.org/name/{a.key}.basetest.eth ↗</a>],
    ["Active", r.active ? "yes" : "no"],
    ["Trust", (r.supportedTrust ?? []).join(", ") || "—"],
    ["x402", r.x402Support ? "supported" : "—"],
    ["Registered", <a key="x" className="underline" href={`${scan}/tx/${a.registerTx}`} target="_blank" rel="noreferrer">view transaction ↗</a>],
  ];
  return (
    <main className="dot-grid min-h-[100svh] px-5 py-10">
      <div className="mx-auto max-w-3xl">
        <BackToHalo href="/#agents" />
        <article className={`mt-6 rounded-[2rem] p-8 lg:p-10 ${blue ? "bg-blue text-white" : "bg-lavender text-blue"}`}>
          <div className="flex items-start justify-between gap-6">
            <div className="w-[min(100%,320px)]">
              <DotText text={r.name.toUpperCase()} dot={7} gap={2} color="currentColor" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.image} alt="" className="h-16 w-16 rounded-2xl" />
          </div>
          <p className="mt-3 font-mono text-xs opacity-80">ERC-8004 agent #{a.agentId} · read from the registry on Base Sepolia</p>
          <p className="mt-5 text-lg leading-snug">{r.description}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {r.services.map((s) => (
              <span key={s.name} className="rounded-full border border-current px-3 py-1 font-mono text-xs">
                {s.name}{s.version ? ` ${s.version}` : ""}: {s.endpoint.replace("https://", "")}
              </span>
            ))}
          </div>
        </article>
        <dl className="mt-6 divide-y divide-gray-100 rounded-3xl border border-gray-100 bg-white">
          {rows.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-6 py-3 sm:grid-cols-[140px_1fr]">
              <dt className="font-mono text-xs uppercase tracking-widest text-gray-500">{k}</dt>
              <dd className="min-w-0 break-words font-mono text-sm text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <details className="mt-6 rounded-3xl border border-gray-100 bg-white p-6">
          <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-blue">Registration file (tokenURI, on chain)</summary>
          <pre className="mt-4 overflow-x-auto text-xs leading-relaxed text-ink">
            {JSON.stringify({ ...r, image: r.image.slice(0, 48) + "…" }, null, 2)}
          </pre>
        </details>
      </div>
    </main>
  );
}
