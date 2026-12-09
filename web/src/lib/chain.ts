// Server-only: Base Sepolia clients, HALO deployment, agent wallets.
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { Attribution } from "ox/erc8021";
import deployments from "./deployments.json";

export const dep = deployments as unknown as {
  chainId: number;
  usdc: Address;
  morpho: Address;
  irm: Address;
  lltv: number;
  market: Address;
  names: Address;
  factory: Address;
  verify: Address;
  calliope: Address;
  selene: Address;
  mirror: Address;
  stocks: Record<
    string,
    {
      token: Address;
      feed: Address;
      /** Coinbase Chainlink NAV feed on Base mainnet; absent for exchange-priced stocks. */
      mainnetFeed?: Address;
      priceSource?: "market";
      mainnetToken?: Address;
      symbol: string;
      morphoMarketId?: Hex;
    }
  >;
  mirrorBatch?: Address;
};

export const TICKERS = Object.keys(dep.stocks).sort();
export const LOAN_TICKERS = TICKERS.filter((t) => dep.stocks[t].morphoMarketId);

const rpc = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";

// 236 stocks × a few reads per vault refresh: large multicall batches keep that to a handful of RPC requests.
export const client = createPublicClient({ chain: baseSepolia, transport: http(rpc), batch: { multicall: { batchSize: 32_768 } } });

function wallet(envKey: string) {
  const pk = process.env[envKey] as Hex | undefined;
  if (!pk) throw new Error(`${envKey} is not set`);
  const account = privateKeyToAccount(pk);
  return createWalletClient({ account, chain: baseSepolia, transport: http(rpc) });
}

/** Calliope sends plans (pays gas). */
export const calliopeWallet = () => wallet("CALLIOPE_PRIVATE_KEY");
/** Selene only signs EIP-712 plans; never sends transactions. */
export const seleneWallet = () => wallet("SELENE_PRIVATE_KEY");

export const explorer = (hash: string) => `https://sepolia.basescan.org/tx/${hash}`;
export const explorerAddress = (a: string) => `https://sepolia.basescan.org/address/${a}`;

export const KIND = { BUY: 1, SELL: 2, BORROW: 3, REPAY: 4, PROTECT: 5 } as const;
export type KindName = keyof typeof KIND;

/**
 * ERC-8021 Builder Code suffix (Base docs: assign-user-attributes → Builder Codes). Register a code at
 * dashboard.base.org and set BUILDER_CODE; every transaction Calliope sends is then attributed to HALO.
 */
export const builderSuffix = (): Hex | undefined => {
  const code = process.env.BUILDER_CODE?.trim();
  return code ? Attribution.toDataSuffix({ codes: [code] }) : undefined;
};
