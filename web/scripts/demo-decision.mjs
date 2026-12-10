// End-to-end on Base Sepolia with real contracts and real USDC: a demo vault on Basenames
// (halodemo.basetest.eth), then one BUY that Calliope sends, Selene signs and the owner approves.
// The vault reads the agents from calliope/selene.basetest.eth and the rules from halodemo.basetest.eth,
// and writes the decision as <n>.calliope.basetest.eth.
import { createPublicClient, createWalletClient, http, parseAbi, decodeEventLog, encodeAbiParameters, keccak256, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import fs from "node:fs";

const dep = JSON.parse(fs.readFileSync(new URL("../src/lib/deployments.json", import.meta.url)));
const { haloVaultAbi, haloFactoryAbi, haloNamesAbi } = await import("./.abi.mjs");
const LABEL = process.env.LABEL ?? "halodemo";
const pub = createPublicClient({ chain: baseSepolia, transport: http() });
const owner = privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
const calliope = privateKeyToAccount(process.env.CALLIOPE_PRIVATE_KEY);
const selene = privateKeyToAccount(process.env.SELENE_PRIVATE_KEY);
const w = (a) => createWalletClient({ account: a, chain: baseSepolia, transport: http() });
const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const send = async (a, req) => {
  const { request } = await pub.simulateContract({ account: a, ...req });
  const h = await w(a).writeContract(request);
  const r = await pub.waitForTransactionReceipt({ hash: h });
  if (r.status !== "success") throw new Error(`reverted ${h}`);
  return { h, r };
};

let vault = process.env.VAULT ?? (await pub.readContract({ address: dep.factory, abi: haloFactoryAbi, functionName: "vaultOfOwner", args: [owner.address] }));
if (/^0x0+$/.test(vault)) {
  const { h } = await send(owner, { address: dep.factory, abi: haloFactoryAbi, functionName: "createVault", args: [LABEL, owner.address] });
  vault = await pub.readContract({ address: dep.factory, abi: haloFactoryAbi, functionName: "vaultOfOwner", args: [owner.address] });
  console.log(`created ${LABEL}.basetest.eth → vault ${vault}  tx ${h}`);
}
const fund = BigInt(process.env.FUND ?? (process.env.VAULT ? "0" : "2000000"));
if (fund > 0n && (await pub.readContract({ address: dep.usdc, abi: erc20, functionName: "balanceOf", args: [vault] })) < fund / 2n) {
  const { h } = await send(owner, { address: dep.usdc, abi: erc20, functionName: "transfer", args: [vault, fund] });
  console.log(`funded vault with ${Number(fund) / 1e6} USDC  tx ${h}`);
}

const ticker = process.env.TICKER ?? "NVDA";
const stock = dep.stocks[ticker].token;
const amount = BigInt(process.env.AMOUNT ?? "250000"); // $0.25
const memo = {
  headline: `BUY $${Number(amount) / 1e6} ${dep.stocks[ticker].symbol}`,
  calliope: `Buy $${Number(amount) / 1e6} of ${ticker} with idle cash.`,
  seleneVerdict: "AGREE",
  selene: "Within every rule on your Basename: trade, daily, position and passkey limits.",
  approval: process.env.VAULT ? "device key (direct test)" : "passkey (owner)",
};
const h = (s) => keccak256(toBytes(s));
const memoHash = keccak256(encodeAbiParameters(Array(5).fill({ type: "bytes32" }),
  [h(memo.headline), h(memo.calliope), h(memo.seleneVerdict), h(memo.selene), h(memo.approval)]));
const nonce = await pub.readContract({ address: vault, abi: haloVaultAbi, functionName: "nonce" });
const plan = { kind: 1, stock, amount, minOut: 0n, collateral: 0n, nonce, deadline: BigInt(Math.floor(Date.now() / 1000) + 600), memoHash };
const typed = {
  domain: { name: "HaloVault", version: "1", chainId: 84532, verifyingContract: vault },
  types: { Plan: [["kind","uint8"],["stock","address"],["amount","uint256"],["minOut","uint256"],["collateral","uint256"],["nonce","uint256"],["deadline","uint256"],["memoHash","bytes32"]].map(([name,type]) => ({ name, type })) },
  primaryType: "Plan", message: plan,
};
const seleneSig = await selene.signTypedData(typed);
const userSig = await owner.signTypedData(typed);
const { h: tx, r } = await send(calliope, { address: vault, abi: haloVaultAbi, functionName: "execute", args: [plan, memo, seleneSig, userSig] });
let id = 0n;
for (const log of r.logs) {
  try { const ev = decodeEventLog({ abi: haloVaultAbi, data: log.data, topics: log.topics }); if (ev.eventName === "Executed") id = ev.args.decisionId; } catch {}
}
await send(calliope, { address: vault, abi: haloVaultAbi, functionName: "attachTxHash", args: [id, tx] });
const node = await pub.readContract({ address: vault, abi: haloVaultAbi, functionName: "node" });
const dNode = await pub.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "decisionNode", args: [node, id] });
const name = await pub.readContract({ address: dep.names, abi: haloNamesAbi, functionName: "name", args: [dNode] });
console.log(`executed ${memo.headline}  tx ${tx}  gas ${r.gasUsed}`);
console.log(`decision Basename: ${name}`);
