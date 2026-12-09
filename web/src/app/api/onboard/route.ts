import { after } from "next/server";
import { isAddress, type Address } from "viem";
import { BASENAME_ROOT, upsertBasename } from "@/lib/basenames";
import { builderSuffix, calliopeWallet, client, dep, explorerAddress } from "@/lib/chain";
import { haloFactoryAbi, haloNamesAbi } from "@/lib/abi";
import { verifyPasskey, type PasskeyProof } from "@/lib/passkey-verify";

/**
 * Creates `label.halo.eth` + a vault. Owner: the user's Base Account passkey wallet (proved by a
 * verified SIWE sign-in), or the device key when they skip it. The device key approves small trades;
 * anything over the user's passkey limit needs the owner. Calliope pays the gas.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { label?: string; approvalKey?: string; passkey?: PasskeyProof };
  const label = (body.label ?? "").toLowerCase().trim();
  if (!/^[a-z0-9-]{3,20}$/.test(label)) {
    return Response.json({ ok: false, error: "Use 3–20 letters, numbers or dashes." }, { status: 400 });
  }
  if (!body.approvalKey || !isAddress(body.approvalKey)) {
    return Response.json({ ok: false, error: "Missing device key." }, { status: 400 });
  }
  const approvalKey = body.approvalKey as Address;
  let owner = approvalKey;
  if (body.passkey) {
    const ok = await verifyPasskey(body.passkey, req.headers.get("host") ?? undefined).catch(() => false);
    if (!ok) return Response.json({ ok: false, error: "Passkey sign-in didn't verify. Try again." }, { status: 401 });
    owner = body.passkey.address;
  }

  const existing = await client.readContract({ address: dep.factory, abi: haloFactoryAbi, functionName: "vaultOfOwner", args: [owner] });
  if (existing !== "0x0000000000000000000000000000000000000000") {
    return Response.json({ ok: true, vault: existing, existing: true });
  }
  const node = await client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "namehashOf", args: [await root(), label] });
  const taken = await client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "recordExists", args: [node] });
  if (taken) return Response.json({ ok: false, error: `${label}.halo.eth is taken.` }, { status: 409 });

  try {
    const w = calliopeWallet();
    const { request, result } = await client.simulateContract({
      account: w.account,
      address: dep.factory,
      abi: haloFactoryAbi,
      functionName: "createVaultFor",
      args: [owner, label, approvalKey],
    });
    const hash = await w.writeContract({ ...request, dataSuffix: builderSuffix() });
    await client.waitForTransactionReceipt({ hash });
    // Public face on Basenames (Base Sepolia): label.halo.basetest.eth → the vault. After the response.
    after(() =>
      upsertBasename(`${label}.${BASENAME_ROOT}`, result, {
        description: `HALO vault ${label}.halo.eth`,
        "halo.name": `${label}.halo.eth`,
        "halo.vault": result,
      }).catch((e) => console.error("basename", (e as Error).message)),
    );
    return Response.json({ ok: true, vault: result, name: `${label}.halo.eth`, txHash: hash, explorer: explorerAddress(result) });
  } catch (e) {
    return Response.json({ ok: false, error: (e as { shortMessage?: string }).shortMessage ?? "Could not create vault." }, { status: 500 });
  }
}

let rootNode: `0x${string}` | undefined;
async function root() {
  rootNode ??= await client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "rootNode" });
  return rootNode;
}
