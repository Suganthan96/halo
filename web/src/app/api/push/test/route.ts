import { getSub, sendPush } from "@/lib/push";

/** Sends a test notification to this device's subscription. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  const r = b?.endpoint ? await getSub(b.endpoint) : undefined;
  if (!r) return Response.json({ ok: false, error: "This device isn't subscribed." }, { status: 404 });
  const ok = await sendPush(r, {
    title: "Selene · HALO",
    body: `Alerts are on for ${r.name ?? "your vault"}. I'll tell you if a loan gets close to Morpho's 77% line.`,
    tag: "halo-test",
    url: "/app",
  });
  return Response.json({ ok });
}
