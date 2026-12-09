import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { zeroAddress, type Address } from "viem";
import { DotText } from "@/components/dot-text";
import { readName, nameHref } from "@/lib/names";
import { basenameUrl, hasBaseProfile } from "@/lib/names-href";
import { dep } from "@/lib/chain";

const scan = "https://sepolia.basescan.org";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return { title: `${decodeURIComponent(name)} · HALO names` };
}

/** A HALO name (ENS-compatible HaloNames registry on Base Sepolia), read live from chain. */
export default function NamePage({ params }: { params: Promise<{ name: string }> }) {
  return (
    <main className="dot-grid min-h-[100svh] px-5 py-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/app" className="font-mono text-xs text-blue">← HALO</Link>
        <Suspense fallback={<p className="mt-6 font-mono text-xs text-gray-500">Reading the name from Base Sepolia…</p>}>
          <NameCard params={params} />
        </Suspense>
      </div>
    </main>
  );
}

function Addr({ a, label }: { a: Address; label?: string }) {
  if (a === zeroAddress) return <span>—</span>;
  return (
    <a className="underline" href={`${scan}/address/${a}`} target="_blank" rel="noreferrer">
      {label ?? a} ↗
    </a>
  );
}

function NameLink({ name }: { name: string }) {
  return (
    <Link className="text-blue underline" href={nameHref(name)}>
      {name}
    </Link>
  );
}

async function NameCard({ params }: { params: Promise<{ name: string }> }) {
  await connection(); // live records
  const { name: raw } = await params;
  const v = await readName(decodeURIComponent(raw));
  const kindLabel = {
    root: "HALO's root name",
    agent: "AI agent",
    user: "User vault",
    decision: "Decision record",
    "decision-part": "Part of a decision record",
    other: "Name",
  }[v.kind];
  const rows: [string, React.ReactNode][] = [
    ["Type", kindLabel],
    ["Owner", <Addr key="o" a={v.owner} />],
    ["Address", <Addr key="a" a={v.addr} />],
    ["Namehash", <code key="h" className="break-all text-xs">{v.node}</code>],
    ["Resolver", <Addr key="r" a={dep.names} label={`HaloNames ${dep.names.slice(0, 6)}…${dep.names.slice(-4)}`} />],
  ];
  rows.push([
    "Basename",
    v.basename ? (
      hasBaseProfile(v.basename.name) ? (
        <a key="b" className="text-blue underline" href={basenameUrl(v.basename.name)} target="_blank" rel="noreferrer">
          {v.basename.name} ↗
        </a>
      ) : (
        <span key="b">{v.basename.name} (sub-name on Base Sepolia)</span>
      )
    ) : (
      "not mirrored to Basenames"
    ),
  ]);
  if (v.parent) rows.push(["Parent", <NameLink key="p" name={v.parent} />]);
  if (v.agentKey) rows.push(["ERC-8004", <Link key="e" className="text-blue underline" href={`/agents/${v.agentKey}`}>agent identity →</Link>]);
  if (v.user) {
    const u = v.user;
    rows.push(
      ["Vault", <Addr key="v" a={u.vault} />],
      ["Agents", (
        <span key="ag" className="flex flex-col">
          <NameLink name="calliope.halo.eth" />
          <NameLink name="selene.halo.eth" />
          <span>approval key <Addr a={u.agents.approvalKey} label={`${u.agents.approvalKey.slice(0, 6)}…${u.agents.approvalKey.slice(-4)}`} /></span>
        </span>
      )],
      ["Rules", `max trade $${u.rules.maxTradeUsd} · max per day $${u.rules.maxDailyUsd} · max ${u.rules.maxPositionPct}% in one stock · max loan ${u.rules.maxLtvPct}% · passkey above $${u.rules.passkeyAboveUsd}`],
      ["Status", u.paused ? "paused" : "active"],
      ["Decisions", `${u.decisions} on chain`],
    );
  }
  return (
    <>
      <article className="mt-6 rounded-[2rem] bg-blue p-8 text-white lg:p-10">
        <div className="w-[min(100%,560px)]">
          <DotText text={v.name.split(".")[0].toUpperCase().slice(0, 12)} dot={7} gap={2} color="currentColor" />
        </div>
        <p className="mt-4 break-all font-mono text-lg">{v.name}</p>
        <p className="mt-2 font-mono text-xs opacity-80">
          {v.exists ? "ENS-compatible name, read live from HaloNames on Base Sepolia" : "This name isn't registered on HALO yet"}
        </p>
      </article>
      <dl className="mt-6 divide-y divide-gray-100 rounded-3xl border border-gray-100 bg-white">
        {rows.map(([k, val]) => (
          <div key={k} className="grid gap-1 px-6 py-3 sm:grid-cols-[140px_1fr]">
            <dt className="font-mono text-xs uppercase tracking-widest text-gray-500">{k}</dt>
            <dd className="min-w-0 break-words font-mono text-sm text-ink">{val}</dd>
          </div>
        ))}
      </dl>
      {v.texts.length > 0 && (
        <section className="mt-6 rounded-3xl border border-gray-100 bg-white p-6">
          <h2 className="font-mono text-xs uppercase tracking-widest text-blue">Text records</h2>
          <dl className="mt-3 divide-y divide-gray-100">
            {v.texts.map((t) => (
              <div key={t.key} className="grid gap-1 py-2 sm:grid-cols-[180px_1fr]">
                <dt className="font-mono text-xs text-gray-500">{t.key}</dt>
                <dd className="min-w-0 break-words text-sm text-ink">
                  {t.key === "halo.txhash" ? (
                    <a className="underline" href={`${scan}/tx/${t.value}`} target="_blank" rel="noreferrer">{t.value} ↗</a>
                  ) : t.key === "halo.time" ? (
                    new Date(Number(t.value) * 1000).toUTCString()
                  ) : (
                    t.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {v.children.length > 0 && (
        <section className="mt-6 rounded-3xl border border-gray-100 bg-white p-6">
          <h2 className="font-mono text-xs uppercase tracking-widest text-blue">
            {v.kind === "user" ? "Decisions (newest first)" : "Sub-names"}
          </h2>
          <ul className="mt-3 flex flex-col gap-2 font-mono text-sm">
            {v.children.map((c) => (
              <li key={c}><NameLink name={c} /></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
