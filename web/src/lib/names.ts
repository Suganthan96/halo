import { namehash, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { client, dep } from "./chain";
import { haloNamesAbi } from "./abi";
import ERC8004 from "./deployments.json";
import { BASENAMES } from "./basenames-const";

/**
 * HALO's names are real Basenames on Base Sepolia (*.basetest.eth), read live from Base's registry and L2Resolver:
 *  - calliope.basetest.eth / selene.basetest.eth: the agents' identity (the vault checks their address records)
 *  - alice.basetest.eth: a user's vault, with the rules the vault enforces as text records
 *  - 33-calliope.basetest.eth: decision #33, its own top-level Basename, written by the vault with the trade
 */
const KEYS = [
  "description", "url", "agent-context", "agent-endpoint[web]", "erc8004",
  "halo.kind", "halo.by", "halo.reason", "halo.user", "halo.vault", "halo.owner", "halo.calliope", "halo.verdict", "halo.selene",
  "halo.approval", "halo.approver", "halo.result", "halo.txhash", "halo.plan", "halo.time", "halo.block",
  "halo.rules", "halo.maxTradeUsd", "halo.maxDailyUsd", "halo.passkeyAboveUsd", "halo.maxPositionPct",
  "halo.maxLoanPct", "halo.allowed", "halo.approvalKey", "halo.agents", "halo.paused", "halo.pendingRulesAt",
] as const;

const registryAbi = parseAbi(["function owner(bytes32) view returns (address)"]);
const resolverAbi = parseAbi([
  "function addr(bytes32) view returns (address)",
  "function text(bytes32,string) view returns (string)",
]);
const h = { address: dep.names, abi: haloNamesAbi } as const;
const res = { address: BASENAMES.resolver, abi: resolverAbi } as const;

export type NameView = {
  name: string;
  node: Hex;
  exists: boolean;
  owner: Address;
  addr: Address;
  texts: { key: string; value: string }[];
  parent?: string;
  children: string[];
  kind: "agent" | "user" | "decision" | "rejection" | "other";
  agentKey?: "calliope" | "selene";
  /** Owned by HALO's contract (records only HALO's rules logic can write). */
  heldByHalo: boolean;
  /** Top-level names: when the rental ends (unix seconds). The vault refuses to act once a trusted name expires. */
  expires?: number;
  user?: {
    owner: Address;
    vault: Address;
    rules: { maxTradeUsd: number; maxDailyUsd: number; passkeyAboveUsd: number; maxPositionPct: number; maxLtvPct: number };
    agents: { calliope: Address; selene: Address; approvalKey: Address };
    paused: boolean;
    decisions: number;
  };
};

/** Old links (alice.halo.eth, d3.alice.halo.eth) land on the Basename. */
export function canonicalName(raw: string) {
  const name = raw.toLowerCase().trim().replace(/\.$/, "");
  return name === "halo.eth" ? "calliope.basetest.eth" : name.replace(/\.halo\.eth$/, ".basetest.eth");
}

export async function readName(raw: string): Promise<NameView> {
  const name = canonicalName(raw);
  const node = namehash(name);
  const labels = name.split(".");
  const [owner, addr, ...texts] = await Promise.all([
    client.readContract({ address: BASENAMES.registry, abi: registryAbi, functionName: "owner", args: [node] }),
    client.readContract({ ...res, functionName: "addr", args: [node] }).catch(() => zeroAddress),
    ...KEYS.map((k) => client.readContract({ ...res, functionName: "text", args: [node, k] }).catch(() => "")),
  ]);
  const view: NameView = {
    name,
    node,
    exists: owner !== zeroAddress,
    owner,
    addr,
    texts: KEYS.map((key, i) => ({ key, value: texts[i] as string })).filter((t) => t.value),
    parent: labels.length > 3 ? labels.slice(1).join(".") : undefined,
    children: [],
    kind: "other",
    heldByHalo: owner.toLowerCase() === dep.names.toLowerCase(),
  };
  if (labels.length === 3) {
    view.expires = Number(await client.readContract({ ...h, functionName: "expiresAt", args: [labels[0]] }).catch(() => 0n));
  }
  const agents = (ERC8004 as unknown as { erc8004?: { agents: Record<string, unknown> } }).erc8004?.agents ?? {};
  if (labels.length === 3 && (labels[0] === "calliope" || labels[0] === "selene")) {
    view.kind = "agent";
    if (labels[0] in agents) view.agentKey = labels[0] as "calliope" | "selene";
    if (labels[0] === "calliope") {
      const total = Number(await client.readContract({ ...h, functionName: "decisionTotal" }));
      const ids = Array.from({ length: Math.min(total, 50) }, (_, i) => BigInt(total - i));
      view.children = await Promise.all(ids.map((id) => decisionName(id)));
    }
  } else if ((labels.length === 3 && /^\d+-calliope$/.test(labels[0])) || (labels.length === 4 && labels[1] === "calliope" && /^\d+$/.test(labels[0]))) {
    view.kind = "decision";
    view.parent = "calliope.basetest.eth";
  } else if (labels.length === 3 && /^\d+-rejected$/.test(labels[0])) {
    view.kind = "rejection";
  } else if (labels.length === 3) {
    const vault = await client.readContract({ ...h, functionName: "vaultOf", args: [node] });
    if (vault !== zeroAddress) {
      view.kind = "user";
      const [userOwner, rules, ag, paused, count] = await Promise.all([
        client.readContract({ ...h, functionName: "owner", args: [node] }),
        client.readContract({ ...h, functionName: "rules", args: [node] }),
        client.readContract({ ...h, functionName: "agents", args: [node] }),
        client.readContract({ ...h, functionName: "paused", args: [node] }),
        client.readContract({ ...h, functionName: "decisionCount", args: [node] }),
      ]);
      const c = Number(count);
      const ids = await Promise.all(
        Array.from({ length: Math.min(c, 50) }, (_, i) =>
          client.readContract({ ...h, functionName: "decisionOf", args: [node, BigInt(c - 1 - i)] }),
        ),
      );
      view.user = {
        owner: userOwner,
        vault,
        rules: {
          maxTradeUsd: Number(rules.maxTradeUsd) / 1e6,
          maxDailyUsd: Number(rules.maxDailyUsd) / 1e6,
          passkeyAboveUsd: Number(rules.passkeyAboveUsd) / 1e6,
          maxPositionPct: rules.maxPositionBps / 100,
          maxLtvPct: rules.maxLtvBps / 100,
        },
        agents: ag,
        paused,
        decisions: c,
      };
      view.children = await Promise.all(ids.map((id) => decisionName(id)));
    }
  }
  return view;
}

/** Name of decision `id`: `<id>-calliope.basetest.eth` (or `<id>.calliope.basetest.eth` if that was squatted). */
async function decisionName(id: bigint) {
  const node = await client.readContract({ ...h, functionName: "decisionNodeOf", args: [id] });
  return client.readContract({ ...h, functionName: "name", args: [node] });
}

export { nameHref } from "./names-href";
