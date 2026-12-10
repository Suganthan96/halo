import type { Address } from "viem";
import { vaultAlerts } from "@/lib/alerts";
import { allSubs, saveSub, sendPush } from "@/lib/push";
import { sessionEvent } from "@/lib/market";
import { briefing } from "@/lib/briefing";

/**
 * Run every minute or two (Vercel Cron or any scheduler; protected by CRON_SECRET when set).
 * For every subscribed device: check its vault and push each new alert once.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if ((secret || process.env.VERCEL) && (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const subs = await allSubs();
  const ev = sessionEvent();
  const cache = new Map<string, Awaited<ReturnType<typeof vaultAlerts>>>();
  let sent = 0, gone = 0;
  for (const r of subs) {
    try {
      const key = `${r.vault}:${r.lastBlock}`;
      const res = cache.get(key) ?? (await vaultAlerts(r.vault as Address, BigInt(r.lastBlock) + 1n));
      cache.set(key, res);
      const fresh = res.alerts.filter((a) => !r.sent.includes(a.id));
      let alive = true;
      for (const a of fresh) {
        alive = await sendPush(r, {
          title: a.level === "danger" ? "Selene · loan alert" : "Selene · heads up",
          body: a.text,
          tag: `halo-${a.ticker ?? "loan"}`,
          url: "/app",
          urgent: a.level === "danger",
        });
        if (!alive) break;
        sent++;
      }
      if (!alive) {
        gone++;
        continue;
      }
      // Morning briefing at the open, summary at the close (once per day each).
      let extra: string[] = [];
      if (ev && !r.sent.includes(`${ev.kind}-${ev.date}`)) {
        const b = await briefing(r.vault as Address, ev.kind, r.openValue);
        alive = await sendPush(r, { title: b.title, body: b.body, tag: `halo-${ev.kind}`, url: "/app", urgent: false });
        if (!alive) {
          gone++;
          continue;
        }
        sent++;
        if (ev.kind === "open") r.openValue = b.value;
        extra = [`${ev.kind}-${ev.date}`];
      }
      // Remember what was sent; forget LTV levels that cleared so they can fire again later.
      const current = new Set(res.alerts.map((a) => a.id));
      r.sent = [
        ...r.sent.filter((id) => id.startsWith("liq-") || /^(open|close)-/.test(id) || current.has(id)),
        ...fresh.map((a) => a.id),
        ...extra,
      ].slice(-100);
      r.lastBlock = res.block.toString();
      await saveSub(r);
    } catch (e) {
      console.error("push alerts failed for", r.vault, (e as Error).message);
    }
  }
  return Response.json({ ok: true, devices: subs.length, sent, gone });
}
