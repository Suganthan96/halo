// Server-only: mirrors HALO names onto real Basenames on Base Sepolia (halo.basetest.eth), so they show up
// outside HALO (explorers, wallets, ENS tooling via Base's resolver). HaloNames stays the source of truth the
// vault reads; Basenames is the public face. Calliope owns the sub-names and writes their records.
import { encodeFunctionData, labelhash, namehash, parseAbi, type Address } from "viem";
import { builderSuffix, calliopeWallet, client } from "./chain";

export const BASENAME_ROOT = "halo.basetest.eth";
export const BASENAMES = {
  registry: "0x1493b2567056c2181630115660963E13A8E32735",
  resolver: "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA",
  reverseRegistrar: "0x876eF94ce0773052a2f81921E70FF25a5e76841f",
} as const satisfies Record<string, Address>;

const registryAbi = parseAbi([
  "function owner(bytes32 node) view returns (address)",
  "function setSubnodeRecord(bytes32 node, bytes32 label, address owner, address resolver, uint64 ttl)",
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
