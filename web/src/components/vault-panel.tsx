"use client";

import Link from "next/link";
import { createDeviceOwner, savedDevicePasskey, type DevicePasskey } from "@/lib/device-passkey";
import { basenameUrl, nameHref, toBasename } from "@/lib/names-href";

import { useEffect, useState } from "react";
import { DotText } from "@/components/dot-text";
import { deviceAccount, saveVault, type SavedVault } from "@/lib/device";
import { VerifyX } from "@/components/verify-x";
import { DotCity } from "@/components/dot-city";
import { PushAlerts } from "@/components/push-alerts";
import { prefetchNonce, signInWithDevicePasskey, signInWithPasskey, type PasskeyProof } from "@/lib/passkey";

export type VaultView = {
  name: string;
  usdc: number;
  total: number;
  debt: number;
  decisions: number;
  holdings: { ticker: string; units: number; collateral: number; value: number; price: number; debt: number; ltv: number | null }[];
};

const usd = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Claim yourname.basetest.eth (a real Basename) + a vault (gasless), then fund it with real Base Sepolia USDC. */
export function Onboard({ onDone }: { onDone: (v: SavedVault) => void }) {
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [nonce, setNonce] = useState<string | null>(null);
  const [passkey, setPasskey] = useState<PasskeyProof | null>(null);

  // Fetched before the tap (so the passkey popup isn't blocked) and refreshed well inside its 10-minute life.
  useEffect(() => {
    const load = () => prefetchNonce().then((r) => setNonce(r.nonce)).catch(() => {});
    load();
    const t = setInterval(load, 4 * 60_000);
    return () => clearInterval(t);
  }, []);

  const signIn = async () => {
    if (!nonce) return;
    setErr(null);
    try {
      setPasskey(await signInWithPasskey(nonce));
    } catch (e) {
      setErr((e as Error).message);
      prefetchNonce().then((r) => setNonce(r.nonce)).catch(() => {});
    }
  };

  // Device passkey: tap 1 makes the passkey (and its wallet), tap 2 signs in with it.
  // Two taps because Safari only shows a passkey prompt straight from a tap.
  const [device, setDevice] = useState<DevicePasskey | null>(null);
  const [making, setMaking] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setDevice(savedDevicePasskey()));
  }, []);
  const makeDevicePasskey = async () => {
    setErr(null);
    setMaking(true);
    try {
      setDevice(await createDeviceOwner(label || "vault"));
    } catch (e) {
      const m = (e as Error).message;
      setErr(/NotAllowed|cancel|abort/i.test(m) ? "Passkey creation was cancelled." : m);
    } finally {
      setMaking(false);
    }
  };
  const signInDevice = async () => {
    if (!nonce) return;
    setErr(null);
    try {
      setPasskey(await signInWithDevicePasskey(nonce, label));
    } catch (e) {
      const m = (e as Error).message;
      setErr(/NotAllowed|cancel|abort/i.test(m) ? "Sign-in was cancelled." : m);
      prefetchNonce().then((r) => setNonce(r.nonce)).catch(() => {});
    }
  };

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const key = deviceAccount().address;
      const r = await fetch("/api/onboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, approvalKey: key, passkey }),
      }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error);
      const v = { address: r.vault, name: r.name ?? `${label}.basetest.eth` };
      saveVault(v);
      onDone(v);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl border border-gray-100 bg-white p-5">
      <p className="font-mono text-xs text-gray-500">STEP 1 · YOUR NAME + VAULT</p>
      <p className="mt-2 text-ink">Claim a name. Your vault, rules and every decision live under it, on chain.</p>
      {passkey ? (
        <p className="mt-3 rounded-2xl bg-blue-50 px-4 py-3 font-mono text-xs text-blue">
          ✓ Passkey wallet {passkey.address.slice(0, 6)}…{passkey.address.slice(-4)} will own the vault
        </p>
      ) : (
        <>
          <button
            onClick={device ? signInDevice : makeDevicePasskey}
            disabled={!nonce || making}
            className="mt-3 h-12 w-full rounded-full border border-blue font-medium text-blue disabled:opacity-40"
          >
            {making
              ? "Creating your passkey wallet…"
              : device
                ? "Confirm with Touch ID / Face ID"
                : "Create a passkey on this device (Touch ID / Face ID)"}
          </button>
          <button onClick={signIn} disabled={!nonce} className="mt-2 w-full font-mono text-xs text-gray-500 underline">
            or use Base Account (can&apos;t send owner transactions on Base Sepolia yet)
          </button>
        </>
      )}
      <p className="mt-2 text-xs text-gray-500">
        {passkey
          ? "Your passkey owns the vault and approves big trades. This phone's key approves small ones by voice."
          : "Optional but recommended: Face ID / Touch ID owns the vault. Skip it and this browser's key owns it."}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
          placeholder="alice"
          maxLength={20}
          className="h-12 min-w-0 flex-1 rounded-full border border-gray-100 px-5 outline-none focus:border-blue"
        />
        <span className="font-mono text-sm text-gray-500">.basetest.eth</span>
      </div>
      <button
        disabled={busy || label.length < 3}
        onClick={create}
        className="mt-3 h-12 w-full rounded-full bg-blue font-medium text-white disabled:opacity-40"
      >
        {busy ? "Creating on Base Sepolia…" : "Create my vault (free)"}
      </button>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
    </section>
  );
}

export function VaultPanel({ saved, view, onReset }: { saved: SavedVault; view: VaultView | null; onReset: () => void }) {
  const [copied, setCopied] = useState(false);
  const empty = view && view.total < 0.01;
  return (
    <section className="rounded-3xl border border-gray-100 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-xs text-gray-500">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href={nameHref(saved.name)} className="text-blue underline">
            {saved.name}
          </Link>
          <a href={basenameUrl(toBasename(saved.name))} target="_blank" rel="noreferrer" className="hover:text-blue" title="Public Basename on Base Sepolia">
            base.org ↗
          </a>
          <a href={`https://sepolia.basescan.org/address/${saved.address}`} target="_blank" rel="noreferrer" className="hover:text-blue">
            vault ↗
          </a>
        </span>
        <span className="whitespace-nowrap">{view ? `${view.decisions} decisions on chain` : "loading…"}</span>
      </div>
      {view && (
        <>
          <div className="mt-2">
            <DotText text={usd(view.total - view.debt).replace(/,/g, "")} dot={5} gap={1.5} />
          </div>
          <p className="mt-1 font-mono text-xs text-gray-500">
            cash {usd(view.usdc)} · stocks {usd(view.total - view.usdc)}
            {view.debt >= 0.005 ? ` · loan ${usd(view.debt)}` : ""}
          </p>
          {view.holdings.length > 0 && (
            <div className="mt-3">
              <DotCity holdings={view.holdings} cash={view.usdc} />
            </div>
          )}
          {view.holdings.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {view.holdings.map((h) => (
                <span key={h.ticker} className="rounded-full bg-blue-50 px-3 py-1 font-mono text-xs text-blue">
                  {h.ticker} {usd(h.value)}
                  {h.debt >= 0.005 && h.ltv !== null ? ` · loan ${(h.ltv * 100).toFixed(0)}%` : ""}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      <PushAlerts saved={saved} />
      {empty && (
        <div className="mt-4 rounded-2xl bg-lavender p-4 text-sm text-blue">
          <p className="font-medium">STEP 2 · Add test USDC (real Circle USDC on Base Sepolia)</p>
          <p className="mt-1">Get free USDC at the Circle faucet (network: Base Sepolia) and send it to your vault:</p>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(saved.address);
              setCopied(true);
            }}
            className="mt-2 w-full truncate rounded-full bg-white px-4 py-2 font-mono text-xs"
          >
            {copied ? "Copied ✓" : saved.address}
          </button>
          <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="mt-2 block text-center underline">
            Open faucet.circle.com ↗
          </a>
        </div>
      )}
      {!empty && <VerifyX vault={saved.address} />}
      <button onClick={onReset} className="mt-3 font-mono text-[11px] text-gray-500 hover:text-danger">
        use another vault
      </button>
    </section>
  );
}
