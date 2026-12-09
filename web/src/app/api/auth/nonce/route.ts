import { newNonce } from "@/lib/siwe-nonce";

export async function GET() {
  return Response.json({ nonce: newNonce() }, { headers: { "cache-control": "no-store" } });
}
