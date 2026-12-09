"use client";

import { useEffect, useState } from "react";
import { DotText } from "@/components/dot-text";
import Link from "next/link";
import { savedVault } from "@/lib/device";
import { nameHref } from "@/lib/names-href";

type D = {
  id: number;
  name: string;
  kind: string;
  headline: string;
  time: number;
  calliope: string;
  verdict: string;
  selene: string;
  approval: string;
  result: string;
  txhash: string;
};

export function DecisionLog() {
  const [items, setItems] = useState<D[] | null>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    const v = savedVault();
    queueMicrotask(() => setName(v?.name ?? null));
    if (!v) return void queueMicrotask(() => setItems([]));
    fetch(`/api/decisions?vault=${v.address}`)
      .then((r) => r.json())
      .then((r) => setItems(r.decisions ?? []))
      .catch(() => setItems([]));
  }, []);

  return (
    <>
      <DotText text="DECISIONS" dot={6} gap={2} />
      <p className="mt-3 text-gray-500">
        Every approved plan is written on chain as an ENS name under {name ?? "your name"}: who proposed, what Selene decided,
        how you approved, and what happened. Nobody can edit them.
      </p>
      {items === null && <p className="mt-6 font-mono text-xs text-gray-500">Reading the chain…</p>}
      {items?.length === 0 && <p className="mt-6 font-mono text-xs text-gray-500">No decisions yet. Ask Calliope for something.</p>}
      <ol className="mt-6 flex flex-col gap-3">
        {items?.map((d) => (
          <li key={d.id} className="rounded-3xl border border-gray-100 bg-white p-4">
            <div className="flex items-center justify-between font-mono text-xs text-gray-500">
              <Link className="text-blue underline" href={nameHref(d.name)}>{d.name}</Link>
              <span>{d.time ? new Date(d.time * 1000).toLocaleString() : ""}</span>
            </div>
            <div className="mt-2">
              <DotText text={d.headline || d.kind} dot={4} gap={1} />
            </div>
            <dl className="mt-3 grid gap-1.5 text-sm">
              <Row who={`calliope.${d.name}`} text={d.calliope} />
              <Row who={`selene.${d.name}`} text={`${d.verdict} · ${d.selene}`} />
              <Row who={`you.${d.name}`} text={`approved by ${d.approval}`} />
              <Row
                who={`tx.${d.name}`}
                text={d.result}
                href={d.txhash ? `https://sepolia.basescan.org/tx/${d.txhash}` : undefined}
              />
            </dl>
          </li>
        ))}
      </ol>
    </>
  );
}

function Row({ who, text, href }: { who: string; text: string; href?: string }) {
  return (
    <div className="rounded-2xl bg-blue-50 px-3 py-2">
      <dt className="font-mono text-[11px] text-gray-500">
        <Link className="hover:text-blue hover:underline" href={nameHref(who)}>{who}</Link>
      </dt>
      <dd className="text-ink">
        {text}
        {href && (
          <a href={href} target="_blank" rel="noreferrer" className="ml-2 text-blue underline">
            tx ↗
          </a>
        )}
      </dd>
    </div>
  );
}
