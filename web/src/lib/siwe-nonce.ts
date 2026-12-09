// Server-only: stateless sign-in nonces (HMAC with a server secret, 10-minute life).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const secret = () => {
  const s = process.env.SELENE_PRIVATE_KEY;
  if (!s) throw new Error("SELENE_PRIVATE_KEY missing");
  return createHmac("sha256", s).update("halo-siwe-v1").digest();
};
const mac = (body: string) => createHmac("sha256", secret()).update(body).digest("hex").slice(0, 24);

export function newNonce() {
  const body = randomBytes(8).toString("hex") + Date.now().toString(16);
  return body + mac(body);
}

export function checkNonce(n: string) {
  if (!/^[0-9a-f]{40,}$/.test(n)) return false;
  const body = n.slice(0, -24);
  const a = Buffer.from(mac(body)), b = Buffer.from(n.slice(-24));
  if (!timingSafeEqual(a, b)) return false;
  return Date.now() - parseInt(body.slice(16), 16) < 10 * 60_000;
}
