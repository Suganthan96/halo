import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { zeroAddress, type Address } from "viem";
import { DotText } from "@/components/dot-text";
import { readName, nameHref, canonicalName } from "@/lib/names";
import { basenameUrl, hasBaseProfile } from "@/lib/names-href";
import { dep } from "@/lib/chain";
import { BASENAMES } from "@/lib/basenames-const";

const scan = "https://sepolia.basescan.org";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return { title: `${canonicalName(decodeURIComponent(name))} · HALO` };
}

/** A HALO Basename on Base Sepolia (*.basetest.eth), read live from Base's registry and L2Resolver. */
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
    agent: "AI agent identity (the vault reads its address record)",
    user: "User vault (rules live in its text records)",
    decision: "Decision record (written by the vault with the trade)",
    rejection: "Rejection record (a plan Selene or you said no to; nothing moved)",
    other: "Basename",
  }[v.kind];
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  // Sub-names (24.calliope.basetest.eth) have no base.org page: link the transaction that wrote them, and the top-level parent.
  const proofTx = v.texts.find((t) => t.key === "halo.txhash")?.value;
  const profile = v.name.split(".").slice(-3).join(".");
  const rows: [string, React.ReactNode][] = [
    ["Type", kindLabel],
    [
      "Registry owner",
      v.heldByHalo ? (
        <span key="o">HALO rules contract <Addr a={dep.names} label={short(dep.names)} /> (no one else can edit these records)</span>
      ) : v.kind === "rejection" ? (
        <span key="o">HALO rejection log <Addr a={v.owner} label={short(v.owner)} /> (accepts only Selene's or your signed &ldquo;no&rdquo;)</span>
      ) : (
        <Addr key="o" a={v.owner} />
      ),
    ],
    ["Address", <Addr key="a" a={v.addr} />],
    ...(v.expires
      ? ([[
          "Expires",
          <span key="x">
            {new Date(v.expires * 1000).toUTCString().slice(5, 16)}
            {v.expires * 1000 < Date.now() ? " · expired: vaults that trust it refuse to trade" : " · anyone can renew it"}
          </span>,
        ]] as [string, React.ReactNode][])
      : []),
    ["Namehash", <code key="h" className="break-all text-xs">{v.node}</code>],
    ["Resolver", <Addr key="r" a={BASENAMES.resolver} label={`Base L2Resolver ${short(BASENAMES.resolver)}`} />],
  ];
  if (hasBaseProfile(v.name)) {
    rows.push([
      "Base profile",
      <a key="b" className="text-blue underline" href={basenameUrl(v.name)} target="_blank" rel="noreferrer">
        base.org/name/{v.name} ↗
      </a>,
    ]);
  }
  if (v.parent) rows.push(["Parent", <NameLink key="p" name={v.parent} />]);
  if (v.agentKey) rows.push(["ERC-8004", <Link key="e" className="text-blue underline" href={`/agents/${v.agentKey}`}>agent identity →</Link>]);
  if (v.kind === "decision") {
    const user = v.texts.find((t) => t.key === "halo.user")?.value;
    if (user) rows.push(["User", <NameLink key="u" name={user} />]);
  }
  if (v.user) {
    const u = v.user;
    rows.push(
      ["Owner", <Addr key="ow" a={u.owner} />],
      ["Vault", <Addr key="v" a={u.vault} />],
      ["Agents", (
        <span key="ag" className="flex flex-col">
          <span><NameLink name="calliope.basetest.eth" /> → <Addr a={u.agents.calliope} label={short(u.agents.calliope)} /></span>
          <span><NameLink name="selene.basetest.eth" /> → <Addr a={u.agents.selene} label={short(u.agents.selene)} /></span>
          <span>approval key <Addr a={u.agents.approvalKey} label={short(u.agents.approvalKey)} /></span>
        </span>
      )],
      ["Rules (enforced)", `max trade $${u.rules.maxTradeUsd} · max per day $${u.rules.maxDailyUsd} · max ${u.rules.maxPositionPct}% in one stock · max loan ${u.rules.maxLtvPct}% · passkey above $${u.rules.passkeyAboveUsd}`],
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
          {v.exists ? "Basename on Base Sepolia, read live from Base's registry and resolver" : "This Basename isn't registered yet"}
        </p>
        {v.exists && (
          <div className="mt-5 flex flex-wrap gap-2 font-mono text-xs">
            {proofTx && (
              <a className="rounded-full bg-white px-4 py-2 text-blue" href={`${scan}/tx/${proofTx}#eventlog`} target="_blank" rel="noreferrer">
                See it written on Basescan ↗
              </a>
            )}
            <a className="rounded-full border border-white/60 px-4 py-2 text-white" href={basenameUrl(profile)} target="_blank" rel="noreferrer">
              {profile === v.name ? "Open on base.org ↗" : `Parent ${profile} on base.org ↗`}
            </a>
          </div>
        )}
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
            {v.kind === "user" || v.kind === "agent" ? "Decisions (newest first)" : "Sub-names"}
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
