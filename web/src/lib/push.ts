// Server-only: Web Push for Selene's alerts while the app is closed.
// Subscriptions live in Upstash Redis when KV_REST_API_URL / KV_REST_API_TOKEN are set (Vercel's
// Upstash integration), otherwise in a local JSON file for development.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { sendNotification, setVapidDetails, type PushSubscription } from "web-push";
import type { Address } from "viem";

export type PushRecord = {
  endpoint: string;
  sub: PushSubscription;
  vault: Address;
  name?: string;
  lastBlock: string;
  sent: string[]; // alert ids already pushed (dedupe)
  openValue?: number; // net value at today's open, for the closing summary
  createdAt: number;
};

const KEY = "halo:push";
const kv = () => {
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
};
async function redis(cmd: (string | number)[]) {
  const k = kv()!;
  const r = await fetch(k.url, { method: "POST", headers: { authorization: `Bearer ${k.token}` }, body: JSON.stringify(cmd), cache: "no-store" });
  const j = (await r.json()) as { result?: unknown; error?: string };
  if (j.error) throw new Error(j.error);
  return j.result;
}
const FILE = path.join(process.cwd(), ".data", "push-subscriptions.json");
async function fileAll(): Promise<Record<string, PushRecord>> {
  return JSON.parse(await readFile(FILE, "utf8").catch(() => "{}"));
}
async function fileSave(all: Record<string, PushRecord>) {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(all, null, 2));
}

export async function allSubs(): Promise<PushRecord[]> {
  if (kv()) {
    const flat = ((await redis(["HGETALL", KEY])) as string[]) ?? [];
    const out: PushRecord[] = [];
    for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
    return out;
  }
  return Object.values(await fileAll());
}
export async function saveSub(r: PushRecord) {
  if (kv()) return void (await redis(["HSET", KEY, r.endpoint, JSON.stringify(r)]));
  const all = await fileAll();
  all[r.endpoint] = r;
  await fileSave(all);
}
export async function removeSub(endpoint: string) {
  if (kv()) return void (await redis(["HDEL", KEY, endpoint]));
  const all = await fileAll();
  delete all[endpoint];
  await fileSave(all);
}
export async function getSub(endpoint: string) {
  return (await allSubs()).find((s) => s.endpoint === endpoint);
}

let ready = false;
function init() {
  if (ready) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error("VAPID keys are not set");
  setVapidDetails(process.env.VAPID_SUBJECT || "https://github.com/Suganthan96/halo", pub, priv);
  ready = true;
}

export type PushMessage = { title: string; body: string; tag?: string; url?: string; urgent?: boolean };

/** Sends one notification. Returns false when the subscription is gone (and removes it). */
export async function sendPush(r: PushRecord, m: PushMessage) {
  init();
  try {
    await sendNotification(r.sub, JSON.stringify(m), { TTL: 3600, urgency: m.urgent ? "high" : "normal" });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) {
      await removeSub(r.endpoint);
      return false;
    }
    throw e;
  }
}
