// Server-only: x402 revenue → Morpho repay. Each HALO vault has a deterministic RevenueBox
// (HaloRevenue.boxOf(vault)) that is the x402 `payTo` for that user's paid agent API. After a
// payment settles, `sweep` repays the vault's Morpho loan first and sends the rest to the vault.
import { parseAbi, parseAbiItem, parseEventLogs, type Address, type Hex } from "viem";
import { haloFactoryAbi, haloVaultAbi } from "./abi";
import { calliopeWallet, client, dep, LOAN_TICKERS, builderSuffix } from "./chain";
import deployments from "./deployments.json";

const D = deployments as unknown as { revenue: Address; revenueBlock: number };
export const REVENUE = D.revenue;

export const revenueAbi = parseAbi([
  "function boxOf(address vault) view returns (address)",
  "function sweep(address vault, address stock) returns (uint256 repaid, uint256 forwarded)",
]);
export const SWEPT = parseAbiItem(
  "event Swept(address indexed vault, address indexed stock, uint256 repaid, uint256 forwarded)",
);

const boxes = new Map<string, Address>(); // box (lowercase) → vault

export async function isHaloVault(vault: Address) {
  return client.readContract({ address: dep.factory, abi: haloFactoryAbi, functionName: "isVault", args: [vault] });
}

export async function boxOf(vault: Address): Promise<Address> {
  const box = await client.readContract({ address: REVENUE, abi: revenueAbi, functionName: "boxOf", args: [vault] });
  boxes.set(box.toLowerCase(), vault);
  return box;
}

export const vaultOfBox = (box: string) => boxes.get(box.toLowerCase());

/** The loan to pay first: the vault's largest Morpho debt (zero address if it has none). */
async function biggestLoan(vault: Address): Promise<Address> {
  const debts = await Promise.all(
    LOAN_TICKERS.map(async (t) => {
      const token = dep.stocks[t].token;
      const d = await client.readContract({ address: vault, abi: haloVaultAbi, functionName: "debtOf", args: [token] });
      return { token, d };
    }),
  );
  const top = debts.sort((a, b) => (b.d > a.d ? 1 : -1))[0];
  return top && top.d > 0n ? top.token : "0x0000000000000000000000000000000000000000";
}

/** Anyone may sweep; Calliope pays the gas. Returns the sweep tx and what it did. */
export async function sweep(vault: Address) {
  const stock = await biggestLoan(vault);
  const w = calliopeWallet();
  const hash: Hex = await w.writeContract({
    address: REVENUE,
    abi: revenueAbi,
    functionName: "sweep",
    args: [vault, stock],
    dataSuffix: builderSuffix(),
  });
  const rcpt = await client.waitForTransactionReceipt({ hash });
  const [ev] = parseEventLogs({ abi: [SWEPT], logs: rcpt.logs, eventName: "Swept" });
  const repaid = ev ? Number(ev.args.repaid) / 1e6 : 0;
  const forwarded = ev ? Number(ev.args.forwarded) / 1e6 : 0;
  return { hash, stock, repaid, forwarded };
}

/** Past sweeps. Public Base Sepolia RPC caps eth_getLogs at 200 blocks, so fall back to windows. */
export async function revenueHistory(vault: Address) {
  const latest = await client.getBlockNumber();
  const start = BigInt(D.revenueBlock);
  const q = (fromBlock: bigint, toBlock: bigint) =>
    client.getLogs({ address: REVENUE, event: SWEPT, args: { vault }, fromBlock, toBlock });
  let logs: Awaited<ReturnType<typeof q>>;
  try {
    logs = await q(start, latest);
  } catch {
    const from = latest - start > 20_000n ? latest - 20_000n : start;
    const windows: Promise<Awaited<ReturnType<typeof q>>>[] = [];
    for (let b = from; b <= latest; b += 200n) windows.push(q(b, b + 199n > latest ? latest : b + 199n).catch(() => []));
    logs = (await Promise.all(windows)).flat();
  }
  return logs.map((l) => ({
    tx: l.transactionHash,
    block: Number(l.blockNumber),
    stock: l.args.stock,
    repaid: Number(l.args.repaid ?? 0n) / 1e6,
    forwarded: Number(l.args.forwarded ?? 0n) / 1e6,
  }));
}
