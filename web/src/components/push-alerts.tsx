"use client";

import { useEffect, useState } from "react";
import type { SavedVault } from "@/lib/device";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function toKey(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Selene's loan alerts as push notifications, so they reach you with the app closed. */
export function PushAlerts({ saved }: { saved: SavedVault }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(ios && !standalone ? "ios-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const brave = Boolean((navigator as { brave?: unknown }).brave);
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await Promise.race([
          reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(KEY) }),
          new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 20_000)),
        ]).catch(() => {
          throw new Error(
            brave
              ? "Brave blocks push by default: open brave://settings/privacy, turn on “Use Google services for push messaging”, restart Brave, then try again."
              : "Couldn't reach your browser's push service. Check your connection and try again.",
          );
        }));
      const r = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vault: saved.address, name: saved.name, subscription: sub.toJSON() }),
      }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error ?? "Couldn't turn on alerts.");
      setState("on");
      await fetch("/api/push/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      setMsg("Sent you a test notification.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
      setMsg(null);
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading" || state === "unsupported") return null;
  return (
    <div className="mt-4 rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-gray-500">Loan alerts</p>
          <p className="mt-1 text-sm text-ink">
            {state === "on"
              ? "On. Selene notifies you even with HALO closed."
              : state === "denied"
                ? "Notifications are blocked for HALO in your browser settings."
                : state === "ios-install"
                  ? "On iPhone: Share → Add to Home Screen, then open HALO from there to turn on alerts."
                  : "Get a notification if a loan nears Morpho's 77% line or is liquidated."}
          </p>
        </div>
        {(state === "off" || state === "on") && (
          <button
            onClick={state === "on" ? disable : enable}
            disabled={busy}
            className={`h-10 shrink-0 rounded-full px-4 text-sm disabled:opacity-40 ${state === "on" ? "border border-blue text-blue" : "bg-blue text-white"}`}
          >
            {busy ? "…" : state === "on" ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      {msg && <p className="mt-2 font-mono text-xs text-blue">{msg}</p>}
    </div>
  );
}
