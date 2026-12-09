"use client";

import { useCallback, useEffect, useState } from "react";
import { createSiweMessage } from "viem/siwe";
import deployments from "@/lib/deployments.json";
import { deviceAccount } from "@/lib/device";

const VERIFY = (deployments as { verify: `0x${string}` }).verify;

/** Base Verify (onchain, Base Sepolia): a verified X account unlocks borrowing. One account per person. */
export function VerifyX() {
  const [state, setState] = useState<"unknown" | "no" | "yes" | "busy">("unknown");
  const [msg, setMsg] = useState<string | null>(null);

  const check = useCallback(async () => {
    const r = await fetch(`/api/verify?address=${deviceAccount().address}`).then((x) => x.json()).catch(() => null);
    setState(r?.verified ? "yes" : "no");
  }, []);

  const verify = useCallback(async () => {
    setState("busy");
    setMsg(null);
    const acct = deviceAccount();
    const message = createSiweMessage({
      address: acct.address,
      chainId: 84532,
      domain: location.host,
      uri: location.origin,
      version: "1",
      nonce: crypto.randomUUID().replace(/-/g, "").slice(0, 16),
      issuedAt: new Date(),
      expirationTime: new Date(Date.now() + 5 * 60_000),
      statement: "Claim eligibility for a Base Verify onchain benefit.",
      resources: [`eip155:84532:${VERIFY}`],
    });
    const signature = await acct.signMessage({ message });
    const r = await fetch("/api/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, signature, address: acct.address }),
    }).then((x) => x.json());
    if (r.ok) {
      setState("yes");
      return;
    }
    if (r.redirect) {
      const back = `${location.origin}/app?verify=1`;
      location.href = `https://verify.base.dev?redirect_uri=${encodeURIComponent(back)}&providers=x`;
      return;
    }
    setState("no");
    setMsg(r.reason === "conditions_not_satisfied" ? "Your X account isn't verified (blue check needed)." : r.reason);
  }, []);

  useEffect(() => {
    queueMicrotask(() => void check());
    // Back from verify.base.dev → finish the claim automatically.
    if (new URLSearchParams(location.search).get("verify") === "1") {
      history.replaceState(null, "", "/app");
      queueMicrotask(() => void verify());
    }
  }, [check, verify]);

  if (state === "yes") return <p className="mt-3 font-mono text-xs text-blue">✓ Verified X account · borrowing unlocked</p>;
  return (
    <div className="mt-3">
      <button
        onClick={verify}
        disabled={state === "busy"}
        className="h-10 w-full rounded-full border border-blue font-mono text-xs text-blue disabled:opacity-50"
      >
        {state === "busy" ? "Checking with Base Verify…" : "Verify with X to unlock borrowing"}
      </button>
      {msg && <p className="mt-1 text-xs text-danger">{msg}</p>}
    </div>
  );
}
