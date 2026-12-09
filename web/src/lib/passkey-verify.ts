// Server-only: verify a Sign-In-With-Ethereum message from a Base Account (passkey smart wallet).
import { parseSiweMessage } from "viem/siwe";
import type { Address, Hex } from "viem";
import { client } from "./chain";
import { checkNonce } from "./siwe-nonce";

export type PasskeyProof = { address: Address; message: string; signature: Hex };

export async function verifyPasskey(p: PasskeyProof, host?: string) {
  const m = parseSiweMessage(p.message);
  if (!m.nonce || !checkNonce(m.nonce)) return false;
  if (m.address?.toLowerCase() !== p.address.toLowerCase()) return false;
  if (host && m.domain && m.domain !== host) return false;
  // Public client verification covers ERC-1271 and ERC-6492 (account not deployed yet).
  return client.verifySiweMessage({ message: p.message, signature: p.signature, address: p.address });
}
