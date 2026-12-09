"use client";

import { useCallback, useEffect, useState } from "react";
import { createSiweMessage } from "viem/siwe";
import deployments from "@/lib/deployments.json";
import { deviceAccount } from "@/lib/device";
import { savedOwner, signMessageWithPasskey } from "@/lib/passkey";
import type { Address } from "viem";

const VERIFY = (deployments as { verify: `0x${string}` }).verify;

/**
 * Base Verify (onchain, Base Sepolia): a verified X account unlocks borrowing. One account per person.
 * The vault checks verification against its owner, so the owner signs: the passkey wallet (Base
 * Account) when it owns the vault, otherwise this browser's key.
 */
export function VerifyX({ vault }: { vault: Address }) {
  const [state, setState] = useState<"unknown" | "no" | "yes" | "busy">("unknown");
  const [msg, setMsg] = useState<string | null>(null);

  const check = useCallback(async () => {
    const r = await fetch(`/api/verify?vault=${vault}`).then((x) => x.json()).catch(() => null);
    setState(r?.verified ? "yes" : "no");
    return r?.owner as Address | undefined;
  }, [vault]);

  const verify = useCallback(async () => {
    setState("busy");
    setMsg(null);
    const owner = await check();
    if (!owner) {
      setState("no");
      return setMsg("Couldn't read the vault's owner.");
    }
    const device = deviceAccount();
    const passkey = savedOwner();
    const usePasskey = passkey?.toLowerCase() === owner.toLowerCase();
    if (!usePasskey && device.address.toLowerCase() !== owner.toLowerCase()) {
      setState("no");
      return setMsg("Sign in with the passkey that owns this vault first.");
    }
    const message = createSiweMessage({
      address: owner,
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
    let signature: `0x${string}`;
    try {
      signature = usePasskey ? await signMessageWithPasskey(owner, message) : await device.signMessage({ message });
    } catch {
      setState("no");
      return setMsg("Signature cancelled.");
    }
    const r = await fetch("/api/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, signature, address: owner }),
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
    setMsg(r.reason === "conditions_not_satisfied" ? "Base Verify says this X account doesn’t meet the rule." : r.reason);
  }, [check]);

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
