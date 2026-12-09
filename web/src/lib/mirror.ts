// Server-only: copies the real Coinbase NAV (Base mainnet Chainlink feeds) onto HALO's Base Sepolia feeds.
import { createPublicClient, createWalletClient, http, parseAbi, type Hex } from "viem";
import { base, baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { dep } from "./chain";

const abi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function push(int256 answer, uint256 updatedAt)",
]);

export async function mirrorPrices() {
  const pk = process.env.MIRROR_PRIVATE_KEY as Hex | undefined;
  if (!pk) throw new Error("MIRROR_PRIVATE_KEY missing");
  const sepoliaRpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
  const mainnet = createPublicClient({ chain: base, transport: http(process.env.BASE_MAINNET_RPC || "https://mainnet.base.org") });
  const sepolia = createPublicClient({ chain: baseSepolia, transport: http(sepoliaRpc) });
  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(sepoliaRpc) });
  let nonce = await sepolia.getTransactionCount({ address: account.address, blockTag: "pending" });
  const pushed: { ticker: string; price: number; hash: string }[] = [];
  // Chainlink-NAV stocks only; exchange-priced ones are pushed in batches by scripts/mirror-prices.mjs.
  for (const [ticker, s] of Object.entries(dep.stocks).filter(([, s]) => s.mainnetFeed)) {
    const [, answer, , updatedAt] = await mainnet.readContract({ address: s.mainnetFeed!, abi, functionName: "latestRoundData" });
    const [, , , mirrored] = await sepolia.readContract({ address: s.feed, abi, functionName: "latestRoundData" });
    if (answer <= 0n || updatedAt <= mirrored) continue;
    const hash = await wallet.writeContract({ address: s.feed, abi, functionName: "push", args: [answer, updatedAt], nonce: nonce++ });
    pushed.push({ ticker, price: Number(answer) / 1e8, hash });
  }
  return pushed;
}
