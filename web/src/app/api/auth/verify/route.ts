import { verifyPasskey, type PasskeyProof } from "@/lib/passkey-verify";

export async function POST(req: Request) {
  const p = (await req.json().catch(() => null)) as PasskeyProof | null;
  if (!p?.address || !p.message || !p.signature) return Response.json({ ok: false }, { status: 400 });
  const ok = await verifyPasskey(p, req.headers.get("host") ?? undefined).catch(() => false);
  return Response.json({ ok, address: ok ? p.address : undefined });
}
