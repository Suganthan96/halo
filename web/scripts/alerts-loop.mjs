// Local scheduler for Selene's push alerts (on Vercel, vercel.json crons call the same route).
//   node --env-file=.env.local scripts/alerts-loop.mjs [baseUrl]
const base = process.argv[2] || "http://localhost:3000";
const every = 90_000;
const tick = async () => {
  try {
    const r = await fetch(`${base}/api/cron/alerts`, {
      headers: process.env.CRON_SECRET ? { authorization: `Bearer ${process.env.CRON_SECRET}` } : {},
    }).then((x) => x.json());
    console.log(new Date().toISOString(), `devices ${r.devices} · sent ${r.sent} · gone ${r.gone}`);
  } catch (e) {
    console.error(new Date().toISOString(), "alerts check failed:", e.message);
  }
};
await tick();
setInterval(tick, every);
