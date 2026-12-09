// Server-only: verify a Sign-In-With-Ethereum message from a Base Account (passkey smart wallet).
import { parseSiweMessage } from "viem/siwe";
import type { Address, Hex } from "viem";
import { client } from "./chain";
import { checkNonce } from "./siwe-nonce";

export type PasskeyProof = { address: Address; message: string; signature: Hex };

/** Returns null when valid, otherwise the reason it failed. */
export async function passkeyProblem(p: PasskeyProof, host?: string): Promise<string | null> {
  const m = parseSiweMessage(p.message);
  if (!m.nonce || !checkNonce(m.nonce)) return "nonce invalid or expired";
  if (m.address?.toLowerCase() !== p.address.toLowerCase()) return "address mismatch";
  if (host && m.domain && m.domain !== host) return `domain ${m.domain} ≠ ${host}`;
  // Public client verification covers ERC-1271 and ERC-6492 (account not deployed yet).
  const ok = await client
    .verifySiweMessage({ message: p.message, signature: p.signature, address: p.address })
    .catch((e: Error) => `verify threw: ${e.message.split("\n")[0]}`);
  if (ok === true) return null;
  return typeof ok === "string" ? ok : `signature invalid (chain ${m.chainId}, sig ${p.signature.length} chars)`;
}

export async function verifyPasskey(p: PasskeyProof, host?: string) {
  const why = await passkeyProblem(p, host);
  if (why) console.warn("passkey sign-in rejected:", why);
  return why === null;
}
