// Mirrors the real Coinbase tokenized-stock NAV feeds (Base mainnet) onto HALO's Base Sepolia feeds.
// Usage: node --env-file=.env.local scripts/mirror-prices.mjs [--loop]
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { base, baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const dep = JSON.parse(readFileSync(new URL("../src/lib/deployments.json", import.meta.url)));
const abi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function push(int256 answer, uint256 updatedAt)",
]);
const mainnet = createPublicClient({ chain: base, transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org") });
const sepolia = createPublicClient({ chain: baseSepolia, transport: http(process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org") });
const account = privateKeyToAccount(process.env.MIRROR_PRIVATE_KEY);
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org") });

async function once() {
  let nonce = await sepolia.getTransactionCount({ address: account.address, blockTag: "pending" });
  const hashes = [];
  for (const [ticker, s] of Object.entries(dep.stocks)) {
    const [, answer, , updatedAt] = await mainnet.readContract({ address: s.mainnetFeed, abi, functionName: "latestRoundData" });
    const [, , , mirrored] = await sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" });
    if (answer <= 0n || updatedAt <= mirrored) {
      console.log(`${ticker.padEnd(5)} up to date ($${(Number(answer) / 1e8).toFixed(2)})`);
      continue;
    }
    const hash = await wallet.writeContract({ address: s.feed, abi, functionName: "push", args: [answer, updatedAt], nonce: nonce++ });
    hashes.push(hash);
    console.log(`${ticker.padEnd(5)} $${(Number(answer) / 1e8).toFixed(2)} (mainnet ${new Date(Number(updatedAt) * 1000).toISOString()}) → ${hash}`);
  }
  for (const h of hashes) await sepolia.waitForTransactionReceipt({ hash: h });
}

await once();
if (process.argv.includes("--loop")) setInterval(() => once().catch(console.error), 5 * 60_000);
