// One-time / repeatable: mirror HALO's names (HaloNames, Base Sepolia) onto real Basenames under
// halo.basetest.eth, and give Calliope and Selene their primary names (ENSIP-19 reverse records).
// Usage: node --env-file=.env.local scripts/basenames-sync.mjs [vaultLabel ...]
import { createPublicClient, createWalletClient, encodeFunctionData, http, labelhash, namehash, parseAbi } from "viem";
import { baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const dep = JSON.parse(readFileSync(new URL("../src/lib/deployments.json", import.meta.url)));
const rpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
const client = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const ROOT = "halo.basetest.eth";
const REG = "0x1493b2567056c2181630115660963E13A8E32735";
const RES = "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA";
const REV = "0x876eF94ce0773052a2f81921E70FF25a5e76841f";
const regAbi = parseAbi(["function owner(bytes32) view returns (address)", "function setSubnodeRecord(bytes32,bytes32,address,address,uint64)"]);
const resAbi = parseAbi(["function setAddr(bytes32,address)", "function setText(bytes32,string,string)", "function multicall(bytes[]) returns (bytes[])", "function name(bytes32) view returns (string)"]);
const revAbi = parseAbi(["function setName(string) returns (bytes32)", "function node(address) view returns (bytes32)"]);
const namesAbi = parseAbi(["function vaultOf(bytes32) view returns (address)", "function text(bytes32,string) view returns (string)", "function owner(bytes32) view returns (address)"]);

const w = (k) => createWalletClient({ account: privateKeyToAccount(process.env[k]), chain: baseSepolia, transport: http(rpc) });
const calliope = w("CALLIOPE_PRIVATE_KEY");

async function upsert(name, addr, texts) {
  const [label, ...rest] = name.split(".");
  const node = namehash(name);
  if ((await client.readContract({ address: REG, abi: regAbi, functionName: "owner", args: [node] })).toLowerCase() !== calliope.account.address.toLowerCase()) {
    const h = await calliope.writeContract({ address: REG, abi: regAbi, functionName: "setSubnodeRecord", args: [namehash(rest.join(".")), labelhash(label), calliope.account.address, RES, 0n] });
    await client.waitForTransactionReceipt({ hash: h });
  }
  const calls = [
    ...(addr ? [encodeFunctionData({ abi: resAbi, functionName: "setAddr", args: [node, addr] })] : []),
    ...Object.entries(texts).filter(([, v]) => v).map(([k, v]) => encodeFunctionData({ abi: resAbi, functionName: "setText", args: [node, k, v] })),
  ];
  const h = await calliope.writeContract({ address: RES, abi: resAbi, functionName: "multicall", args: [calls] });
  await client.waitForTransactionReceipt({ hash: h });
  console.log(`✓ ${name} → ${addr ?? "(no addr)"}`);
}

const N = { address: dep.names, abi: namesAbi };
const t = (name, k) => client.readContract({ ...N, functionName: "text", args: [namehash(name), k] });

for (const a of ["calliope", "selene"]) {
  const haloName = `${a}.halo.eth`;
  await upsert(`${a}.${ROOT}`, dep[a], {
    description: await t(haloName, "description"),
    "agent-context": await t(haloName, "agent-context"),
    erc8004: dep.erc8004?.agents?.[a] ? `eip155:84532:${dep.erc8004.identityRegistry}#${dep.erc8004.agents[a].agentId}` : "",
    url: `https://github.com/Suganthan96/halo`,
    "halo.name": haloName,
  });
}

for (const label of process.argv.slice(2)) {
  const haloName = `${label}.halo.eth`;
  const vault = await client.readContract({ ...N, functionName: "vaultOf", args: [namehash(haloName)] });
  if (/^0x0+$/.test(vault)) { console.log(`skip ${label}: not a HALO vault`); continue; }
  await upsert(`${label}.${ROOT}`, vault, { description: `HALO vault ${haloName}`, "halo.name": haloName, "halo.vault": vault });
}

// Primary names (ENSIP-19): each agent signs its own reverse record.
for (const [a, k] of [["calliope", "CALLIOPE_PRIVATE_KEY"], ["selene", "SELENE_PRIVATE_KEY"]]) {
  const wal = w(k);
  const h = await wal.writeContract({ address: REV, abi: revAbi, functionName: "setName", args: [`${a}.${ROOT}`] });
  await client.waitForTransactionReceipt({ hash: h });
  const rnode = await client.readContract({ address: REV, abi: revAbi, functionName: "node", args: [wal.account.address] });
  console.log(`✓ primary name ${wal.account.address} → ${await client.readContract({ address: RES, abi: resAbi, functionName: "name", args: [rnode] })}`);
}
