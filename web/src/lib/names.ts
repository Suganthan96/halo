import { namehash, zeroAddress, type Address, type Hex } from "viem";
import { client, dep } from "./chain";
import { haloNamesAbi } from "./abi";
import ERC8004 from "./deployments.json";
import { basenameAddr } from "./basenames";
import { toBasename } from "./names-href";

/** Record keys HALO writes (ENSIP-5 text records + ENSIP-26 agent records + HALO's decision records). */
const KEYS = [
  "description",
  "url",
  "agent-context",
  "agent-endpoint[web]",
  "erc8004",
  "halo.vault",
  "halo.kind",
  "halo.verdict",
  "halo.approval",
  "halo.result",
  "halo.plan",
  "halo.time",
  "halo.block",
  "halo.txhash",
] as const;

const n = { address: dep.names, abi: haloNamesAbi } as const;

export type NameView = {
  name: string;
  node: Hex;
  exists: boolean;
  owner: Address;
  addr: Address;
  texts: { key: string; value: string }[];
  parent?: string;
  children: string[];
  kind: "root" | "agent" | "user" | "decision" | "decision-part" | "other";
  /** Public Basename on Base Sepolia, when it has been created. */
  basename?: { name: string; addr: Address };
  agentKey?: "calliope" | "selene";
  user?: {
    vault: Address;
    rules: { maxTradeUsd: number; maxDailyUsd: number; passkeyAboveUsd: number; maxPositionPct: number; maxLtvPct: number };
    agents: { calliope: Address; selene: Address; approvalKey: Address };
    paused: boolean;
    decisions: number;
  };
};

/** Every name under halo.eth that HALO's registry knows: root, agents, users, decisions and their parts. */
export async function readName(raw: string): Promise<NameView> {
  const name = raw.toLowerCase().replace(/\.$/, "");
  const node = namehash(name);
  const labels = name.split(".");
  const parent = labels.length > 2 ? labels.slice(1).join(".") : undefined;
  const [exists, owner, addr, ...texts] = await Promise.all([
    client.readContract({ ...n, functionName: "recordExists", args: [node] }),
    client.readContract({ ...n, functionName: "owner", args: [node] }),
    client.readContract({ ...n, functionName: "addr", args: [node] }),
    ...KEYS.map((k) => client.readContract({ ...n, functionName: "text", args: [node, k] })),
  ]);
  const view: NameView = {
    name,
    node,
    exists: exists || name === "halo.eth",
    owner,
    addr,
    texts: KEYS.map((key, i) => ({ key, value: texts[i] as string })).filter((t) => t.value),
    parent,
    children: [],
    kind: "other",
  };
  const bn = toBasename(name);
  const bnAddr = bn !== name ? await basenameAddr(bn) : undefined;
  if (bnAddr && bnAddr !== zeroAddress) view.basename = { name: bn, addr: bnAddr };
  const agents = (ERC8004 as unknown as { erc8004?: { agents: Record<string, unknown> } }).erc8004?.agents ?? {};
  if (name === "halo.eth") {
    view.kind = "root";
    view.children = ["calliope.halo.eth", "selene.halo.eth"];
  } else if (labels.length === 3 && (labels[0] === "calliope" || labels[0] === "selene")) {
    view.kind = "agent";
    if (labels[0] in agents) view.agentKey = labels[0] as "calliope" | "selene";
  } else if (labels.length === 3) {
    const vault = await client.readContract({ ...n, functionName: "vaultOf", args: [node] });
    if (vault !== zeroAddress) {
      view.kind = "user";
      const [rules, ag, paused, count] = await Promise.all([
        client.readContract({ ...n, functionName: "rules", args: [node] }),
        client.readContract({ ...n, functionName: "agents", args: [node] }),
        client.readContract({ ...n, functionName: "paused", args: [node] }),
        client.readContract({ ...n, functionName: "decisionCount", args: [node] }),
      ]);
      view.user = {
        vault,
        rules: {
          maxTradeUsd: Number(rules.maxTradeUsd),
          maxDailyUsd: Number(rules.maxDailyUsd),
          passkeyAboveUsd: Number(rules.passkeyAboveUsd),
          maxPositionPct: rules.maxPositionBps / 100,
          maxLtvPct: rules.maxLtvBps / 100,
        },
        agents: ag,
        paused,
        decisions: Number(count),
      };
      // newest first, last 50
      view.children = Array.from({ length: Math.min(Number(count), 50) }, (_, i) => `d${Number(count) - i}.${name}`);
    }
  } else if (labels.length === 4 && /^d\d+$/.test(labels[0])) {
    view.kind = "decision";
    view.children = ["calliope", "selene", "you", "tx"].map((p) => `${p}.${name}`);
  } else if (labels.length === 5 && /^d\d+$/.test(labels[1])) {
    view.kind = "decision-part";
  }
  return view;
}

export { nameHref } from "./names-href";
