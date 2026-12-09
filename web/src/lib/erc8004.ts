// Server-only: read an agent's ERC-8004 identity straight from the official IdentityRegistry.
import { cacheLife } from "next/cache";
import { hexToString, parseAbi, type Address } from "viem";
import { client } from "./chain";
import deployments from "./deployments.json";

const E = (deployments as unknown as {
  erc8004: { identityRegistry: Address; reputationRegistry: Address; agents: Record<string, { agentId: number; registerTx: string }> };
}).erc8004;
export const ERC8004 = E;

const abi = parseAbi([
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "function getMetadata(uint256 agentId, string metadataKey) view returns (bytes)",
]);

export type Registration = {
  type: string;
  name: string;
  description: string;
  image: string;
  services: { name: string; endpoint: string; version?: string }[];
  x402Support: boolean;
  active: boolean;
  registrations: { agentId: number; agentRegistry: string }[];
  supportedTrust?: string[];
};

export async function readAgent(key: string) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const a = E.agents[key];
  if (!a) return null;
  const id = BigInt(a.agentId);
  const call = <T,>(functionName: "tokenURI" | "ownerOf" | "getAgentWallet", args: [bigint]) =>
    client.readContract({ address: E.identityRegistry, abi, functionName, args }) as Promise<T>;
  const [uri, owner, wallet, ens] = await Promise.all([
    call<string>("tokenURI", [id]),
    call<Address>("ownerOf", [id]),
    call<Address>("getAgentWallet", [id]).catch(() => undefined),
    client
      .readContract({ address: E.identityRegistry, abi, functionName: "getMetadata", args: [id, "ens"] })
      .then((b) => (b === "0x" ? undefined : hexToString(b)))
      .catch(() => undefined),
  ]);
  const json = uri.startsWith("data:application/json;base64,")
    ? Buffer.from(uri.slice("data:application/json;base64,".length), "base64").toString()
    : await fetch(uri).then((r) => r.text());
  return { key, agentId: a.agentId, registerTx: a.registerTx, registry: E.identityRegistry, owner, wallet, ens, registration: JSON.parse(json) as Registration };
}
