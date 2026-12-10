// Server-only: logs turned-down plans as `<n>-rejected.basetest.eth` through HaloRejections. Selene signs her own
// rejections; the user's are signed in the browser. Calliope only pays the gas.
import { type Address, type Hex } from "viem";
import { builderSuffix, calliopeWallet, client, seleneWallet } from "./chain";
import { haloRejectionsAbi } from "./abi";
import deployments from "./deployments.json";

export const REJECTIONS = (deployments as { rejections?: Address }).rejections;
export const BY_SELENE = 1;
export const BY_USER = 2;

export const rejectionTypes = {
  Rejection: [
    { name: "vault", type: "address" },
    { name: "headlineHash", type: "bytes32" },
    { name: "reasonHash", type: "bytes32" },
    { name: "by", type: "uint8" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

export async function rejectionNonce(vault: Address) {
  if (!REJECTIONS) throw new Error("HaloRejections not deployed");
  return client.readContract({ address: REJECTIONS, abi: haloRejectionsAbi, functionName: "nonces", args: [vault] });
}

/** Sends a signed rejection; returns the Basename it was written to ("" if only the event). */
export async function submitRejection(vault: Address, headline: string, reason: string, by: number, sig: Hex) {
  if (!REJECTIONS) throw new Error("HaloRejections not deployed");
  const w = calliopeWallet();
  const { request, result } = await client.simulateContract({
    account: w.account,
    address: REJECTIONS,
    abi: haloRejectionsAbi,
    functionName: "logRejection",
    args: [vault, headline, reason, by, sig],
  });
  const hash = await w.writeContract({ ...request, dataSuffix: builderSuffix() });
  await client.waitForTransactionReceipt({ hash });
  return { hash, id: Number(result[0]), name: `${Number(result[0])}-rejected.basetest.eth` };
}

/** Selene's own "no": she signs it, Calliope sends it. */
export async function logSeleneRejection(vault: Address, headline: string, reason: string) {
  const nonce = await rejectionNonce(vault);
  const { keccak256, toBytes } = await import("viem");
  const sig = await seleneWallet().signTypedData({
    domain: { name: "HaloRejections", version: "1", chainId: 84532, verifyingContract: REJECTIONS! },
    types: rejectionTypes,
    primaryType: "Rejection",
    message: { vault, headlineHash: keccak256(toBytes(headline)), reasonHash: keccak256(toBytes(reason)), by: BY_SELENE, nonce },
  });
  return submitRejection(vault, headline.slice(0, 120), reason.slice(0, 300), BY_SELENE, sig);
}
