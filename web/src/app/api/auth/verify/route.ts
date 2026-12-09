import { passkeyProblem, type PasskeyProof } from "@/lib/passkey-verify";

export async function POST(req: Request) {
  const p = (await req.json().catch(() => null)) as PasskeyProof | null;
  if (!p?.address || !p.message || !p.signature) return Response.json({ ok: false, error: "missing fields" }, { status: 400 });
  const why = await passkeyProblem(p, req.headers.get("host") ?? undefined).catch((e: Error) => e.message);
  if (why) console.warn("passkey sign-in rejected:", why, "\n", p.message);
  return Response.json({ ok: !why, error: why ?? undefined, address: why ? undefined : p.address });
}
