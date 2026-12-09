// Calliope and Selene hand calliope/selene.basetest.eth to HaloBasenames, which then sets their address records:
// the vault reads those records to know who may send plans and whose signature counts.
import { createPublicClient, createWalletClient, http, namehash, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import fs from "node:fs";

const dep = JSON.parse(fs.readFileSync(new URL("../../contracts/deployments/base-sepolia.json", import.meta.url)));
const NAMES = process.env.HALO_BASENAMES ?? dep.basenames;
const REGISTRY = "0x1493b2567056c2181630115660963E13A8E32735";
const RESOLVER = "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA";
const pub = createPublicClient({ chain: baseSepolia, transport: http() });
const reg = parseAbi(["function owner(bytes32) view returns (address)", "function setOwner(bytes32,address)"]);
const res = parseAbi(["function addr(bytes32) view returns (address)", "function text(bytes32,string) view returns (string)"]);
const hb = parseAbi(["function setAgentAddr(bytes32,address)"]);
const deployer = privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);

for (const [label, key] of [["calliope", "CALLIOPE_PRIVATE_KEY"], ["selene", "SELENE_PRIVATE_KEY"]]) {
  const node = namehash(`${label}.basetest.eth`);
  const agent = privateKeyToAccount(process.env[key]);
  if ((await pub.readContract({ address: REGISTRY, abi: reg, functionName: "owner", args: [node] })).toLowerCase() !== NAMES.toLowerCase()) {
    const w = createWalletClient({ account: agent, chain: baseSepolia, transport: http() });
    const h = await w.writeContract({ address: REGISTRY, abi: reg, functionName: "setOwner", args: [node, NAMES] });
    await pub.waitForTransactionReceipt({ hash: h });
    console.log(`${label}.basetest.eth → HaloBasenames`, h);
  }
  if ((await pub.readContract({ address: RESOLVER, abi: res, functionName: "addr", args: [node] })).toLowerCase() !== agent.address.toLowerCase()) {
    const w = createWalletClient({ account: deployer, chain: baseSepolia, transport: http() });
    const h = await w.writeContract({ address: NAMES, abi: hb, functionName: "setAgentAddr", args: [node, agent.address] });
    await pub.waitForTransactionReceipt({ hash: h });
  }
  const a = await pub.readContract({ address: RESOLVER, abi: res, functionName: "addr", args: [node] });
  const d = await pub.readContract({ address: RESOLVER, abi: res, functionName: "text", args: [node, "description"] });
  console.log(`${label}.basetest.eth addr=${a} owner=HaloBasenames description="${d.slice(0, 60)}"`);
}
