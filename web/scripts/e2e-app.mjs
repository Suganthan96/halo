// End-to-end through the running app: /api/talk (Calliope on Groq proposes, Selene on OpenRouter checks)
// → approve with the vault's device key → /api/execute (Selene signs, Calliope sends, vault checks Basename rules).
import { privateKeyToAccount } from "viem/accounts";
import { encodeAbiParameters, keccak256, toBytes } from "viem";

const BASE = process.env.APP ?? "http://localhost:3000";
const vault = process.env.VAULT;
const key = privateKeyToAccount(process.env.APPROVAL_PRIVATE_KEY);
const h = (s) => keccak256(toBytes(s));
const types = { Plan: [["kind","uint8"],["stock","address"],["amount","uint256"],["minOut","uint256"],["collateral","uint256"],["nonce","uint256"],["deadline","uint256"],["memoHash","bytes32"]].map(([name, type]) => ({ name, type })) };

for (const text of process.argv.slice(2)) {
  console.log(`\nYOU: ${text}`);
  const t = await fetch(`${BASE}/api/talk`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, vault }) }).then((r) => r.json());
  for (const turn of t.turns) console.log(`${turn.agent.toUpperCase()}: ${turn.text}`);
  if (t.models) console.log(`  models: ${JSON.stringify(t.models)}`);
  for (const c of t.checks ?? []) console.log(`  ${c.ok ? "✓" : "✗"} ${c.label}${c.detail ? ` (${c.detail})` : ""}`);
  if (!t.proposal) { console.log("  (no plan to approve)"); continue; }
  console.log(`  APPROVED: ${t.proposal.headline} (${t.proposal.verdict})`);
  for (const ex of [t.proposal.exec, ...(t.proposal.more ?? [])]) {
    const { plan, memo, ticket } = ex;
    const approval = "device key (e2e test)";
    const m = { ...memo, approval };
    const memoHash = keccak256(encodeAbiParameters(Array(5).fill({ type: "bytes32" }), [h(m.headline), h(m.calliope), h(m.seleneVerdict), h(m.selene), h(m.approval)]));
    const userSig = await key.signTypedData({
      domain: { name: "HaloVault", version: "1", chainId: 84532, verifyingContract: vault },
      types, primaryType: "Plan",
      message: { kind: plan.kind, stock: plan.stock, amount: BigInt(plan.amount), minOut: BigInt(plan.minOut), collateral: BigInt(plan.collateral), nonce: BigInt(plan.nonce), deadline: BigInt(plan.deadline), memoHash },
    });
    const x = await fetch(`${BASE}/api/execute`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticket, approval, userSig }) }).then((r) => r.json());
    if (!x.ok) { console.log(`  VAULT REFUSED: ${x.error}`); break; }
    console.log(`  ✓ ${x.decision.result}  tx ${x.txHash}  record ${x.decision.name}`);
  }
}
