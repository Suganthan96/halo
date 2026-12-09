// Server-only: verify a Sign-In-With-Ethereum message from a Base Account (passkey smart wallet).
// Base Account's message is lighter than strict EIP-4361 (domain without port, no Version or
// Issued At lines), so parse it field by field instead of with a strict SIWE parser.
import type { Address, Hex } from "viem";
import { client } from "./chain";
import { checkNonce } from "./siwe-nonce";
import { CHAIN_ID } from "./plan-typed";

export type PasskeyProof = { address: Address; message: string; signature: Hex };

function parse(message: string) {
  const lines = message.split("\n");
  const head = lines[0]?.match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?(\S+) wants you to sign in with your Ethereum account:$/i);
  const fields: Record<string, string> = {};
  for (const l of lines.slice(2)) {
    const m = l.match(/^([A-Za-z ]+): (.+)$/);
    if (m) fields[m[1].trim().toLowerCase()] = m[2].trim();
  }
  return { domain: head?.[1], address: lines[1]?.trim(), fields };
}

const hostname = (h: string) => h.replace(/:\d+$/, "").toLowerCase();

/** Returns null when valid, otherwise the reason it failed. */
export async function passkeyProblem(p: PasskeyProof, host?: string): Promise<string | null> {
  const m = parse(p.message);
  if (!m.domain || !m.address) return "not a sign-in message";
  if (m.address.toLowerCase() !== p.address.toLowerCase()) return "address mismatch";
  if (host && hostname(m.domain) !== hostname(host)) return `domain ${m.domain} ≠ ${host}`;
  const nonce = m.fields["nonce"];
  if (!nonce || !checkNonce(nonce)) return "nonce invalid or expired";
  if (m.fields["chain id"] && Number(m.fields["chain id"]) !== CHAIN_ID) return `wrong chain ${m.fields["chain id"]}`;
  const exp = m.fields["expiration time"];
  if (exp && Date.parse(exp) < Date.now()) return "sign-in expired";
  // Smart-wallet aware: ERC-1271 if deployed, ERC-6492 if the Base Account isn't deployed yet.
  const ok = await client
    .verifyMessage({ address: p.address, message: p.message, signature: p.signature })
    .catch((e: Error) => `verify threw: ${e.message.split("\n")[0]}`);
  if (ok === true) return null;
  return typeof ok === "string" ? ok : "signature invalid";
}

export async function verifyPasskey(p: PasskeyProof, host?: string) {
  const why = await passkeyProblem(p, host);
  if (why) console.warn("passkey sign-in rejected:", why);
  return why === null;
}
