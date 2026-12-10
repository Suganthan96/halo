import { mirrorPrices } from "@/lib/mirror";

/** Run every few minutes (Vercel Cron or any scheduler). Protected by CRON_SECRET when set. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if ((secret || process.env.VERCEL) && (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const pushed = await mirrorPrices();
    return Response.json({ ok: true, pushed });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
