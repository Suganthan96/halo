import { isAddress, type Address } from "viem";
import type { PushSubscription } from "web-push";
import { client } from "@/lib/chain";
import { isHaloVault } from "@/lib/revenue";
import { getSub, removeSub, saveSub } from "@/lib/push";

/** Turn on Selene's push alerts for a vault on this device. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { vault?: string; name?: string; subscription?: PushSubscription } | null;
  const sub = b?.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return Response.json({ ok: false, error: "bad subscription" }, { status: 400 });
  if (!b?.vault || !isAddress(b.vault) || !(await isHaloVault(b.vault as Address)))
    return Response.json({ ok: false, error: "not a HALO vault" }, { status: 400 });
  const prev = await getSub(sub.endpoint);
  await saveSub({
    endpoint: sub.endpoint,
    sub,
    vault: b.vault as Address,
    name: b.name?.slice(0, 64),
    lastBlock: prev?.vault === b.vault ? prev.lastBlock : (await client.getBlockNumber()).toString(),
    sent: prev?.vault === b.vault ? prev.sent : [],
    createdAt: prev?.createdAt ?? Date.now(),
  });
  return Response.json({ ok: true });
}

/** Turn them off. */
export async function DELETE(req: Request) {
  const b = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (b?.endpoint) await removeSub(b.endpoint);
  return Response.json({ ok: true });
}
