// Server-only: mirrors HALO names onto real Basenames on Base Sepolia (halo.basetest.eth), so they show up
// outside HALO (explorers, wallets, ENS tooling via Base's resolver). HaloNames stays the source of truth the
// vault reads; Basenames is the public face. Calliope owns the sub-names and writes their records.
import { encodeFunctionData, labelhash, namehash, parseAbi, type Address } from "viem";
import { builderSuffix, calliopeWallet, client } from "./chain";

export const BASENAME_ROOT = "halo.basetest.eth";
const CONTROLLER = "0x49ae3cc2e3aa768b1e5654f5d3c6002144a59581" as const;
export const BASENAMES = {
  registry: "0x1493b2567056c2181630115660963E13A8E32735",
  resolver: "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA",
  reverseRegistrar: "0x876eF94ce0773052a2f81921E70FF25a5e76841f",
} as const satisfies Record<string, Address>;

const registryAbi = parseAbi([
  "function owner(bytes32 node) view returns (address)",
  "function setSubnodeRecord(bytes32 node, bytes32 label, address owner, address resolver, uint64 ttl)",
]);
const controllerAbi = parseAbi([
  "function available(string) view returns (bool)",
  "function registerPrice(string,uint256) view returns (uint256)",
  "function register((string name,address owner,uint256 duration,address resolver,bytes[] data,bool reverseRecord)) payable",
]);
const resolverAbi = parseAbi([
  "function setAddr(bytes32 node, address a)",
  "function setText(bytes32 node, string key, string value)",
  "function multicall(bytes[] data) returns (bytes[])",
  "function addr(bytes32 node) view returns (address)",
  "function text(bytes32 node, string key) view returns (string)",
]);

export { toBasename } from "./names-href";

/**
 * Create `label.parent` (if needed) owned by Calliope, then set its address and text records in one tx.
 * Idempotent: an existing sub-name only gets its records rewritten.
 */
export async function upsertBasename(name: string, addr: Address | undefined, texts: Record<string, string>) {
  const w = calliopeWallet();
  const [label, ...rest] = name.split(".");
  const parent = namehash(rest.join("."));
  const node = namehash(name);
  const owner = await client.readContract({ address: BASENAMES.registry, abi: registryAbi, functionName: "owner", args: [node] });
  const hashes: `0x${string}`[] = [];
  if (owner.toLowerCase() !== w.account.address.toLowerCase()) {
    const h = await w.writeContract({
      address: BASENAMES.registry,
      abi: registryAbi,
      functionName: "setSubnodeRecord",
      args: [parent, labelhash(label), w.account.address, BASENAMES.resolver, 0n],
      dataSuffix: builderSuffix(),
    });
    await client.waitForTransactionReceipt({ hash: h });
    hashes.push(h);
  }
  const calls = [
    ...(addr ? [encodeFunctionData({ abi: resolverAbi, functionName: "setAddr", args: [node, addr] })] : []),
    ...Object.entries(texts)
      .filter(([, v]) => v)
      .map(([k, v]) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, k, v.slice(0, 500)] })),
  ];
  if (calls.length) {
    const h = await w.writeContract({
      address: BASENAMES.resolver,
      abi: resolverAbi,
      functionName: "multicall",
      args: [calls],
      dataSuffix: builderSuffix(),
    });
    await client.waitForTransactionReceipt({ hash: h });
    hashes.push(h);
  }
  return { name, hashes };
}

/** Public lookup of a Basename's address (used by the in-app name page). */
export async function basenameAddr(name: string) {
  try {
    return await client.readContract({ address: BASENAMES.resolver, abi: resolverAbi, functionName: "addr", args: [namehash(name)] });
  } catch {
    return undefined;
  }
}

/**
 * Register `label.basetest.eth` (a top-level Basename, so base.org shows a profile page) owned by Calliope,
 * pointing at the vault. Paid by Calliope in Base Sepolia ETH. Skips if someone else already holds it.
 */
export async function registerVaultBasename(label: string, vault: Address) {
  const w = calliopeWallet();
  const name = `${label}.basetest.eth`;
  const node = namehash(name);
  const owner = await client.readContract({ address: BASENAMES.registry, abi: registryAbi, functionName: "owner", args: [node] });
  if (owner.toLowerCase() !== w.account.address.toLowerCase()) {
    const free = await client.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "available", args: [label] });
    if (!free) return { name, skipped: "taken" as const };
    const year = 31_536_000n;
    const price = await client.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "registerPrice", args: [label, year] });
    const h = await w.writeContract({
      address: CONTROLLER,
      abi: controllerAbi,
      functionName: "register",
      args: [{ name: label, owner: w.account.address, duration: year, resolver: BASENAMES.resolver, data: [], reverseRecord: false }],
      value: (price * 105n) / 100n,
      dataSuffix: builderSuffix(),
    });
    await client.waitForTransactionReceipt({ hash: h });
  }
  return upsertBasename(name, vault, {
    description: `HALO vault ${label}.halo.eth (Calliope proposes, Selene checks)`,
    "halo.name": `${label}.halo.eth`,
    "halo.vault": vault,
    url: "https://github.com/Suganthan96/halo",
  });
}
