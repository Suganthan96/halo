import { after } from "next/server";
import { toBasename, upsertBasename } from "@/lib/basenames";
import { decodeEventLog, isErc6492Signature, parseErc6492Signature, recoverTypedDataAddress, type Address, type Hex } from "viem";
import { openTicket } from "@/lib/agents/agents";
import { runChecks } from "@/lib/agents/checks";
import { builderSuffix, calliopeWallet, client, dep, explorer, seleneWallet } from "@/lib/chain";
import { haloNamesAbi, haloVaultAbi } from "@/lib/abi";
import { toContractPlan, typedPlan, type Memo } from "@/lib/plan-typed";
import { readVault } from "@/lib/vault";
import { corporateActionHold } from "@/lib/stocks";
import type { ExecuteResponse } from "@/lib/types";

const KINDS = ["", "BUY", "SELL", "BORROW", "REPAY", "PROTECT"] as const;

export async function POST(req: Request) {
  const fail = (error: string, status = 400) => Response.json({ ok: false, error } satisfies ExecuteResponse, { status });
  const body = (await req.json().catch(() => ({}))) as { ticket?: string; approval?: string; userSig?: Hex };
  if (!body.ticket || !body.userSig) return fail("Missing approval.");
  let t;
  try {
    t = openTicket(body.ticket);
  } catch (e) {
    return fail((e as Error).message);
  }
  const approval = (body.approval ?? "button").slice(0, 60);
  const vault = t.vault as Address;
  const memo: Memo = { headline: t.headline, calliope: t.calliope, seleneVerdict: t.verdict, selene: t.selene, approval };
  const typed = typedPlan(vault, t.plan, memo);

  // 1. Who approved? Must be the user's approval key or owner (the vault re-checks this on-chain).
  const state = await readVault(vault);
  // Device key: a plain ECDSA signature. Passkey owner (Base Account smart wallet): ERC-1271, or
  // ERC-6492-wrapped while the account isn't deployed yet; verifyTypedData handles both.
  let userSig = body.userSig;
  const signer = await recoverTypedDataAddress({ ...typed, signature: userSig }).catch(() => undefined);
  const isKey = signer?.toLowerCase() === state.approvalKey.toLowerCase();
  const isOwner =
    signer?.toLowerCase() === state.owner.toLowerCase() ||
    (!isKey && (await client.verifyTypedData({ ...typed, address: state.owner, signature: userSig }).catch(() => false)));
  if (!isOwner && !isKey) return fail("That approval wasn't signed by your device or wallet.");
  if (isOwner && isErc6492Signature(userSig)) {
    // First passkey approval: deploy the owner's Base Account with its own factory call (anyone may),
    // then the vault checks the inner signature with ERC-1271.
    const { address: factory, data, signature } = parseErc6492Signature(userSig);
    const code = await client.getCode({ address: state.owner });
    if ((!code || code === "0x") && factory && data) {
      const hash = await calliopeWallet().sendTransaction({ to: factory, data });
      await client.waitForTransactionReceipt({ hash });
    }
    userSig = signature;
  }
  if (t.needsPasskey && !isOwner) return fail("This one is over your limit: approve it with your passkey wallet.");
  if (BigInt(t.plan.nonce) !== state.nonce) return fail("Something else ran first. Ask again for a fresh plan.");

  // 2. Selene re-checks against the state right now, before she signs.
  const kind = KINDS[t.plan.kind] as (typeof KINDS)[number];
  if (kind && kind !== "PROTECT") {
    const h = state.holdings.find((x) => x.token.toLowerCase() === t.plan.stock.toLowerCase());
    const hold = h ? await corporateActionHold(`${h.ticker}c`).catch(() => undefined) : undefined;
    const recheck = runChecks(state, { action: kind, ticker: h?.ticker, amount_usd: 0 }, { hold: hold?.description.toLowerCase() });
    const blockers = recheck?.blockers ?? [];
    if (blockers.length) return fail(`Selene stopped it: ${blockers[0]}`);
  }

  // 3. Selene signs the same EIP-712 plan; Calliope sends it.
  const seleneSig = await seleneWallet().signTypedData(typed);
  const calliope = calliopeWallet();
  const args = [toContractPlan(t.plan, memo), memo, seleneSig, userSig] as const;
  try {
    const { request } = await client.simulateContract({
      account: calliope.account,
      address: vault,
      abi: haloVaultAbi,
      functionName: "execute",
      args,
    });
    const hash = await calliope.writeContract({ ...request, dataSuffix: builderSuffix() });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") return fail("The transaction reverted.");

    let id = 0;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== vault.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: haloVaultAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Executed") id = Number((ev.args as { decisionId: bigint }).decisionId);
      } catch {}
    }
    // 4. Add the tx hash to tx.d<id>.<user>.halo.eth (write-once).
    const attach = await calliope.writeContract({
      address: vault,
      abi: haloVaultAbi,
      functionName: "attachTxHash",
      args: [BigInt(id), hash],
      dataSuffix: builderSuffix(),
    });
    await client.waitForTransactionReceipt({ hash: attach });

    const dNode = await client.readContract({
      address: dep.names,
      abi: haloNamesAbi,
      functionName: "decisionNode",
      args: [state.node, BigInt(id)],
    });
    const txNode = await client.readContract({
      address: dep.names,
      abi: haloNamesAbi,
      functionName: "namehashOf",
      args: [dNode, "tx"],
    });
    const [name, result] = await Promise.all([
      client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "name", args: [dNode] }),
      client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "text", args: [txNode, "halo.result"] }),
    ]);
    // Mirror the decision onto Basenames: d<id>.<user>.halo.basetest.eth. After the response.
    after(async () => {
      try {
        const seleneNode = await client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "namehashOf", args: [dNode, "selene"] });
        const [headline, verdict] = await Promise.all([
          client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "text", args: [dNode, "description"] }),
          client.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "text", args: [seleneNode, "halo.verdict"] }),
        ]);
        await upsertBasename(toBasename(name), vault, {
          description: headline,
          "halo.verdict": verdict,
          "halo.result": result,
          "halo.txhash": hash,
          "halo.name": name,
        });
      } catch (e) {
        console.error("basename", (e as Error).message);
      }
    });
    return Response.json({
      ok: true,
      txHash: hash,
      explorer: explorer(hash),
      decision: { id, name, result },
      say: { calliope: `Done. I ${result}.`, selene: `Recorded on chain as ${name.split(".")[0]}.` },
    } satisfies ExecuteResponse);
  } catch (e) {
    const msg = (e as { shortMessage?: string }).shortMessage ?? (e as Error).message;
    console.error("execute", msg);
    return fail(`The vault refused it: ${msg.slice(0, 160)}`);
  }
}
