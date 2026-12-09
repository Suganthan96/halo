// Registers Calliope and Selene in the official ERC-8004 IdentityRegistry on Base Sepolia.
// Each agent registers from its own wallet, so it owns its identity NFT. The registration
// file (EIP-8004 #registration-v1) is stored on chain as a data: URI, and the agents' ENS-style
// names (calliope.halo.eth / selene.halo.eth in HaloNames) get a record pointing back to it.
//
// Run from web/:  node --env-file=.env.local --env-file=../contracts/.env scripts/register-agents.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, parseEventLogs, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const IDENTITY = "0x8004A818BFB912233c491871b3d84c89A494BD9e"; // erc-8004/erc-8004-contracts README, Base Sepolia
const REPUTATION = "0x8004B663056A597Dffe9eCcC1965A193B7388713";
const REGISTRY_ID = `eip155:84532:${IDENTITY}`;
const REPO = "https://github.com/Suganthan96/halo";
// The image lives on chain too (data: URI of HALO's icon), so the identity never points at a dead link.
const IMAGE = `data:image/svg+xml;base64,${readFileSync(new URL("../public/icon.svg", import.meta.url)).toString("base64")}`;

const depPath = new URL("../../contracts/deployments/base-sepolia.json", import.meta.url);
const webDepPath = new URL("../src/lib/deployments.json", import.meta.url);
const dep = JSON.parse(readFileSync(depPath, "utf8"));

const rpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
const pub = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const wallet = (pk) => createWalletClient({ account: privateKeyToAccount(pk), chain: baseSepolia, transport: http(rpc) });

const idAbi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function setMetadata(uint256 agentId, string metadataKey, bytes metadataValue)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
const namesAbi = parseAbi([
  "function rootNode() view returns (bytes32)",
  "function namehashOf(bytes32 parent, string label) pure returns (bytes32)",
  "function setText(bytes32 node, string key, string value)",
]);

const AGENTS = {
  calliope: {
    pk: process.env.CALLIOPE_PRIVATE_KEY,
    name: "Calliope",
    description:
      "HALO's proposer. Listens to the user by voice, reads their vault, live Coinbase tokenized-stock prices (Chainlink NAV) and ENS rules, and proposes one plan (buy, sell, borrow, repay, protect). Model: Groq. Sends approved plans to the user's HaloVault on Base; cannot move money without Selene's EIP-712 signature and the user's approval.",
  },
  selene: {
    pk: process.env.SELENE_PRIVATE_KEY,
    name: "Selene",
    description:
      "HALO's checker. Tests every plan from Calliope against the user's on-chain rules (trade, daily and per-stock limits, cash, fresh price, loan level vs Morpho's 77% line), can only make a plan safer, and signs the final EIP-712 plan the vault re-checks. Model: OpenRouter. Speaks loan alerts.",
  },
};

function registration(key, agentId) {
  const a = AGENTS[key];
  const doc = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: a.name,
    description: a.description,
    image: IMAGE,
    services: [
      { name: "web", endpoint: REPO },
      { name: "ENS", endpoint: `${key}.halo.eth`, version: "v1" },
    ],
    x402Support: false,
    active: true,
    registrations: agentId === undefined ? [] : [{ agentId: Number(agentId), agentRegistry: REGISTRY_ID }],
    supportedTrust: ["reputation"],
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(doc)).toString("base64")}`;
}

async function send(w, req) {
  const hash = await w.writeContract(req);
  const rcpt = await pub.waitForTransactionReceipt({ hash });
  if (rcpt.status !== "success") throw new Error(`tx failed ${hash}`);
  return rcpt;
}

const deployer = wallet(process.env.DEPLOYER_PRIVATE_KEY);
const out = dep.erc8004?.agents ?? {};

for (const key of Object.keys(AGENTS)) {
  const w = wallet(AGENTS[key].pk);
  const me = w.account.address;

  // Gas for the agent's own registration txs.
  const bal = await pub.getBalance({ address: me });
  if (bal < parseEther("0.0002")) {
    const hash = await deployer.sendTransaction({ to: me, value: parseEther("0.0005") });
    await pub.waitForTransactionReceipt({ hash });
    console.log(`funded ${key} ${me}`);
  }

  let agentId = out[key]?.agentId !== undefined ? BigInt(out[key].agentId) : undefined;
  if (agentId === undefined) {
    const rcpt = await send(w, { address: IDENTITY, abi: idAbi, functionName: "register", args: [registration(key)] });
    const [ev] = parseEventLogs({ abi: idAbi, logs: rcpt.logs, eventName: "Registered" });
    agentId = ev.args.agentId;
    console.log(`${key}: registered agentId ${agentId} (tx ${rcpt.transactionHash})`);
    // Final file now that the agentId is known (registrations[] must name it).
    await send(w, { address: IDENTITY, abi: idAbi, functionName: "setAgentURI", args: [agentId, registration(key, agentId)] });
    await send(w, { address: IDENTITY, abi: idAbi, functionName: "setMetadata", args: [agentId, "ens", toHex(`${key}.halo.eth`)] });
    out[key] = { agentId: Number(agentId), owner: me, registerTx: rcpt.transactionHash };
  } else {
    const want = registration(key, agentId);
    const have = await pub.readContract({ address: IDENTITY, abi: idAbi, functionName: "tokenURI", args: [agentId] });
    if (have !== want) {
      const r = await send(w, { address: IDENTITY, abi: idAbi, functionName: "setAgentURI", args: [agentId, want] });
      console.log(`${key}: agentId ${agentId} registration updated (tx ${r.transactionHash})`);
    } else console.log(`${key}: agentId ${agentId} up to date`);
  }

  // Link back from the agent's name in HaloNames (ENSIP-25-style agent-registration record).
  const root = await pub.readContract({ address: dep.names, abi: namesAbi, functionName: "rootNode" });
  const node = await pub.readContract({ address: dep.names, abi: namesAbi, functionName: "namehashOf", args: [root, key] });
  await send(deployer, { address: dep.names, abi: namesAbi, functionName: "setText", args: [node, `agent-registration[${REGISTRY_ID}][${agentId}]`, "1"] });
  await send(deployer, { address: dep.names, abi: namesAbi, functionName: "setText", args: [node, "erc8004", `${REGISTRY_ID}#${agentId}`] });

  const owner = await pub.readContract({ address: IDENTITY, abi: idAbi, functionName: "ownerOf", args: [agentId] });
  console.log(`${key}: owner ${owner} ${owner === me ? "✓" : "✗"}`);
}

dep.erc8004 = { identityRegistry: IDENTITY, reputationRegistry: REPUTATION, agents: out };
writeFileSync(depPath, JSON.stringify(dep, null, 2) + "\n");
const webDep = JSON.parse(readFileSync(webDepPath, "utf8"));
webDep.erc8004 = dep.erc8004;
writeFileSync(webDepPath, JSON.stringify(webDep, null, 2) + "\n");
console.log(JSON.stringify(dep.erc8004, null, 2));
