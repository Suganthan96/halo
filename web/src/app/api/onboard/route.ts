import { isAddress, namehash, parseAbi, zeroAddress, type Address } from "viem";
import { BASENAMES } from "@/lib/basenames-const";
import { builderSuffix, calliopeWallet, client, dep, explorerAddress } from "@/lib/chain";
import { haloFactoryAbi, haloNamesAbi } from "@/lib/abi";
import { verifyPasskey, type PasskeyProof } from "@/lib/passkey-verify";

/**
 * Creates the Basename `label.basetest.eth` + a vault: the name points at the vault and holds the rules the vault
 * enforces (as text records). HALO's rules contract owns the name record so only it can change them. Owner: the user's Base Account passkey wallet (proved by a
 * verified SIWE sign-in), or the device key when they skip it. The device key approves small trades;
 * anything over the user's passkey limit needs the owner. Calliope pays the gas.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { label?: string; approvalKey?: string; passkey?: PasskeyProof };
  const label = (body.label ?? "").toLowerCase().trim();
  if (!/^[a-z0-9-]{5,20}$/.test(label)) {
    return Response.json({ ok: false, error: "Use 5–20 letters, numbers or dashes." }, { status: 400 });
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
  const name = `${label}.basetest.eth`;
  const node = namehash(name);
  const [vaultOf, regOwner, available] = await Promise.all([
    client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "vaultOf", args: [node] }),
    client.readContract({ address: BASENAMES.registry, abi: registryAbi, functionName: "owner", args: [node] }),
    client.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "available", args: [label] }),
  ]);
  const heldByHalo = regOwner.toLowerCase() === dep.names.toLowerCase();
  if (vaultOf !== zeroAddress || (!heldByHalo && !available)) {
    return Response.json({ ok: false, error: `${name} is taken on Basenames.` }, { status: 409 });
  }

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
    return Response.json({ ok: true, vault: result, name, txHash: hash, explorer: explorerAddress(result) });
  } catch (e) {
    return Response.json({ ok: false, error: (e as { shortMessage?: string }).shortMessage ?? "Could not create vault." }, { status: 500 });
  }
}

const CONTROLLER = "0x49aE3cC2e3AA768B1e5654f5D3C6002144A59581" as const;
const registryAbi = parseAbi(["function owner(bytes32) view returns (address)"]);
const controllerAbi = parseAbi(["function available(string) view returns (bool)"]);
