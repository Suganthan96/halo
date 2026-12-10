import { isAddress, type Address, type Hex } from "viem";
import { BY_USER, REJECTIONS, rejectionNonce, submitRejection } from "@/lib/rejections";

/** GET: what the browser signs to log the user's own "no" (nonce + contract). */
export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "vault required" }, { status: 400 });
  const nonce = await rejectionNonce(vault as Address);
  return Response.json({ contract: REJECTIONS, nonce: nonce.toString(), by: BY_USER });
}

/** POST: the user's signed rejection → `<n>-rejected.basetest.eth`. The contract checks the signature. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { vault?: string; headline?: string; reason?: string; sig?: Hex };
  if (!b.vault || !isAddress(b.vault) || !b.headline || !b.sig) return Response.json({ ok: false, error: "missing fields" }, { status: 400 });
  try {
    const r = await submitRejection(b.vault as Address, b.headline.slice(0, 120), (b.reason ?? "rejected by you").slice(0, 300), BY_USER, b.sig);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return Response.json({ ok: false, error: (e as { shortMessage?: string }).shortMessage ?? "couldn't log it" }, { status: 400 });
  }
}
