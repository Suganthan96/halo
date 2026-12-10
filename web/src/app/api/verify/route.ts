import { BaseError, ContractFunctionRevertedError, isAddress, type Address, type Hex } from "viem";
import { builderSuffix, calliopeWallet, client, dep, seleneWallet } from "@/lib/chain";
import { haloVaultAbi, haloVerifyAbi } from "@/lib/abi";

/**
 * Base Verify onchain flow (docs: sdks/base-verify/verify-users-onchain).
 * GET  ?address=0x…  → { verified }
 * POST { message, signature, address } → forwards the SIWE to verify.base.dev, then Calliope relays
 *      HaloVerify.claimFor(user, identityHash, expiration, signature).
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const vault = u.searchParams.get("vault");
  let a = u.searchParams.get("address");
  // The vault checks verification against its owner, so resolve the owner when given a vault.
  if (vault && isAddress(vault)) {
    a = await client.readContract({ address: vault as Address, abi: haloVaultAbi, functionName: "owner" });
  }
  if (!a || !isAddress(a)) return Response.json({ error: "address or vault required" }, { status: 400 });
  const verified = await client.readContract({ address: dep.verify, abi: haloVerifyAbi, functionName: "isVerified", args: [a as Address] });
  return Response.json({ owner: a, verified, contract: dep.verify });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    message?: string;
    signature?: Hex;
    address?: string;
    // Link mode: `address` is the wallet you verified with at verify.base.dev (e.g. your Base Account),
    // `owner` is the vault owner, who signed `consent`.
    mode?: "link";
    owner?: string;
    consent?: string;
    consentSig?: Hex;
  };
  if (!body.message || !body.signature || !body.address || !isAddress(body.address)) {
    return Response.json({ ok: false, error: "missing message/signature/address" }, { status: 400 });
  }
  const linking = body.mode === "link";
  if (linking) {
    if (!body.owner || !isAddress(body.owner) || !body.consent || !body.consentSig) {
      return Response.json({ ok: false, reason: "missing owner consent" }, { status: 400 });
    }
    const c = body.consent;
    const at = Date.parse(c.match(/Time: (\S+)/)?.[1] ?? "");
    if (!c.includes(body.owner) || !c.includes(body.address) || !(Date.now() - at < 10 * 60_000)) {
      return Response.json({ ok: false, reason: "The link request is stale. Try again." });
    }
    const ok = await client
      .verifyMessage({ address: body.owner as Address, message: c, signature: body.consentSig })
      .catch(() => false);
    if (!ok) return Response.json({ ok: false, reason: "The vault owner didn't sign the link." });
  }
  const r = await fetch("https://verify.base.dev/v1/onchain_verifications", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: body.message, signature: body.signature }),
  });
  const data = (await r.json().catch(() => ({}))) as {
    identityHash?: Hex;
    expiration?: number;
    signature?: Hex;
    message?: string;
    error?: string;
  };
  if (!r.ok) {
    const reason = data.message ?? data.error ?? `status ${r.status}`;
    // verification_not_found / needs_reauth → the user links X at verify.base.dev, then retries.
    return Response.json({ ok: false, reason, redirect: /not_found|needs_reauth/.test(reason) }, { status: 200 });
  }
  try {
    const w = linking ? seleneWallet() : calliopeWallet();
    const { request } = linking
      ? await client.simulateContract({
          account: w.account,
          address: dep.verify,
          abi: haloVerifyAbi,
          functionName: "link",
          args: [body.owner as Address, body.address as Address, data.identityHash!, data.expiration!, data.signature!],
        })
      : await client.simulateContract({
          account: w.account,
          address: dep.verify,
          abi: haloVerifyAbi,
          functionName: "claimFor",
          args: [body.address as Address, data.identityHash!, data.expiration!, data.signature!],
        });
    const hash = await w.writeContract({ ...(request as Parameters<typeof w.writeContract>[0]), dataSuffix: builderSuffix() });
    await client.waitForTransactionReceipt({ hash });
    return Response.json({ ok: true, txHash: hash });
  } catch (e) {
    const rev = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    const name = rev instanceof ContractFunctionRevertedError ? rev.data?.errorName : undefined;
    if (name === "AlreadyVerified") return Response.json({ ok: true, already: true });
    if (name === "IdentityUsed") {
      const other = await client
        .readContract({ address: dep.verify, abi: haloVerifyAbi, functionName: "identityOwner", args: [data.identityHash!] })
        .catch(() => null);
      const short = other ? `${other.slice(0, 6)}…${other.slice(-4)}` : "another wallet";
      return Response.json({
        ok: false,
        reason: `This X account already verified ${short}. One X account can unlock borrowing for one wallet only, so open the vault owned by ${short}.`,
      });
    }
    if (name === "VerificationExpired") return Response.json({ ok: false, reason: "The verification expired. Try again." });
    return Response.json({ ok: false, reason: (e as { shortMessage?: string }).shortMessage ?? "claim failed" });
  }
}
