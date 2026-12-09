// Top-level Basenames on Base Sepolia (base.org profile pages only show name.basetest.eth, not sub-names):
// calliope.basetest.eth, selene.basetest.eth (owned by each agent) and vault names (owned by Calliope).
// Usage: DEPLOYER_PRIVATE_KEY=… node --env-file=.env.local scripts/basenames-toplevel.mjs [vaultLabel ...]
import { createPublicClient, createWalletClient, encodeFunctionData, http, namehash, parseAbi } from "viem";
import { baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const dep = JSON.parse(readFileSync(new URL("../src/lib/deployments.json", import.meta.url)));
const rpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
const client = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const CTL = "0x49ae3cc2e3aa768b1e5654f5d3c6002144a59581";
const RES = "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA";
const REV = "0x876eF94ce0773052a2f81921E70FF25a5e76841f";
const ctlAbi = parseAbi([
  "function available(string) view returns (bool)",
  "function registerPrice(string,uint256) view returns (uint256)",
  "function register((string name,address owner,uint256 duration,address resolver,bytes[] data,bool reverseRecord)) payable",
]);
const resAbi = parseAbi(["function setAddr(bytes32,address)", "function setText(bytes32,string,string)", "function multicall(bytes[]) returns (bytes[])", "function name(bytes32) view returns (string)"]);
const revAbi = parseAbi(["function setName(string) returns (bytes32)", "function node(address) view returns (bytes32)"]);
const namesAbi = parseAbi(["function vaultOf(bytes32) view returns (address)", "function text(bytes32,string) view returns (string)"]);
const w = (pk) => createWalletClient({ account: privateKeyToAccount(pk), chain: baseSepolia, transport: http(rpc) });
const payer = w(process.env.DEPLOYER_PRIVATE_KEY);
const calliope = w(process.env.CALLIOPE_PRIVATE_KEY);
const selene = w(process.env.SELENE_PRIVATE_KEY);
const YEAR = 31536000n;

async function register(label, owner) {
  if (!(await client.readContract({ address: CTL, abi: ctlAbi, functionName: "available", args: [label] }))) return console.log(`${label}.basetest.eth already registered`);
  const price = await client.readContract({ address: CTL, abi: ctlAbi, functionName: "registerPrice", args: [label, YEAR] });
  const h = await payer.writeContract({ address: CTL, abi: ctlAbi, functionName: "register", args: [{ name: label, owner, duration: YEAR, resolver: RES, data: [], reverseRecord: false }], value: (price * 105n) / 100n });
  await client.waitForTransactionReceipt({ hash: h });
  console.log(`registered ${label}.basetest.eth → owner ${owner}`);
}
async function records(wallet, name, addr, texts) {
  const node = namehash(name);
  const calls = [encodeFunctionData({ abi: resAbi, functionName: "setAddr", args: [node, addr] }),
    ...Object.entries(texts).filter(([, v]) => v).map(([k, v]) => encodeFunctionData({ abi: resAbi, functionName: "setText", args: [node, k, v] }))];
  const h = await wallet.writeContract({ address: RES, abi: resAbi, functionName: "multicall", args: [calls] });
  await client.waitForTransactionReceipt({ hash: h });
}
const N = { address: dep.names, abi: namesAbi };
const t = (name, k) => client.readContract({ ...N, functionName: "text", args: [namehash(name), k] });

for (const [a, wal] of [["calliope", calliope], ["selene", selene]]) {
  await register(a, wal.account.address);
  const h = `${a}.halo.eth`;
  await records(wal, `${a}.basetest.eth`, wal.account.address, {
    description: await t(h, "description"),
    "agent-context": await t(h, "agent-context"),
    erc8004: `eip155:84532:${dep.erc8004.identityRegistry}#${dep.erc8004.agents[a].agentId}`,
    url: "https://github.com/Suganthan96/halo",
    "halo.name": h,
  });
  const r = await wal.writeContract({ address: REV, abi: revAbi, functionName: "setName", args: [`${a}.basetest.eth`] });
  await client.waitForTransactionReceipt({ hash: r });
  const rn = await client.readContract({ address: REV, abi: revAbi, functionName: "node", args: [wal.account.address] });
  console.log(`✓ ${a}.basetest.eth, primary name now ${await client.readContract({ address: RES, abi: resAbi, functionName: "name", args: [rn] })}`);
}
for (const label of process.argv.slice(2)) {
  const vault = await client.readContract({ ...N, functionName: "vaultOf", args: [namehash(`${label}.halo.eth`)] });
  if (/^0x0+$/.test(vault)) { console.log(`skip ${label}`); continue; }
  await register(label, calliope.account.address);
  await records(calliope, `${label}.basetest.eth`, vault, { description: `HALO vault ${label}.halo.eth (Calliope proposes, Selene checks)`, "halo.name": `${label}.halo.eth`, "halo.vault": vault, url: "https://github.com/Suganthan96/halo" });
  console.log(`✓ ${label}.basetest.eth → vault ${vault}`);
}
