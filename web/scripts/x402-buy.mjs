// A buyer agent pays for Calliope's stock brief over x402 (real Circle USDC on Base Sepolia,
// settled by the public x402.org facilitator). The revenue goes to the vault's RevenueBox,
// which the server sweeps into the vault's Morpho loan.
//
// Follows Base's "call a paid service" guidance (docs.base.org/build-on-base/accept-payments):
// a spend policy checked before every signature (network, asset, scheme, per-call and session
// caps), and the paid response treated as untrusted input.
//
//   node --env-file=../contracts/.env scripts/x402-buy.mjs <vault> [baseUrl]
import { wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { createPublicClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const vault = process.argv[2];
const base = process.argv[3] || "http://localhost:3000";
if (!vault) throw new Error("usage: x402-buy.mjs <vault> [baseUrl]");

// Spend policy (base units of USDC, 6 decimals).
const NETWORK = "eip155:84532";
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e"; // Circle USDC, Base Sepolia
const MAX_PER_CALL = 50_000n; // $0.05
const MAX_SESSION = 200_000n; // $0.20
const REVENUE = "0xBB185FAB9759363785E107A9ee1BcD9Fb885C116"; // HaloRevenue
let spent = 0n;

// The only acceptable payee is the vault's own RevenueBox, read from chain (not from the server).
const pub = createPublicClient({ chain: baseSepolia, transport: http(process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org") });
const box = await pub.readContract({
  address: REVENUE,
  abi: parseAbi(["function boxOf(address vault) view returns (address)"]),
  functionName: "boxOf",
  args: [vault],
});

const signer = privateKeyToAccount(process.env.X402_BUYER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY);
const client = new x402Client().register(NETWORK, new ExactEvmScheme(signer));
client.onBeforePaymentCreation(async ({ selectedRequirements: r }) => {
  const amount = BigInt(r.amount);
  if (r.network !== NETWORK) return { abort: true, reason: `wrong network ${r.network}` };
  if (r.scheme !== "exact") return { abort: true, reason: `unsupported scheme ${r.scheme}` };
  if (r.asset.toLowerCase() !== USDC.toLowerCase()) return { abort: true, reason: `not USDC: ${r.asset}` };
  if (r.payTo.toLowerCase() !== box.toLowerCase()) return { abort: true, reason: `payee ${r.payTo} is not the vault's RevenueBox ${box}` };
  if (amount > MAX_PER_CALL) return { abort: true, reason: `price ${amount} over per-call cap ${MAX_PER_CALL}` };
  if (spent + amount > MAX_SESSION) return { abort: true, reason: "session cap reached" };
  spent += amount;
});
const pay = wrapFetchWithPayment(fetch, client);
const httpClient = new x402HTTPClient(client);

console.log(`buyer ${signer.address} → ${base}/api/x402/brief?vault=${vault} (pays box ${box})`);
const res = await pay(`${base}/api/x402/brief?vault=${vault}`);
const result = await httpClient.processResponse(res);
console.log("status", res.status, "payment", result.paymentStatus, result.header?.transaction ?? result.header?.error ?? result.header?.errorReason ?? "");

// Untrusted input: accept only the expected shape, plain numbers, sane prices.
const body = result.body;
const stocks = Array.isArray(body?.stocks)
  ? body.stocks.filter(
      (s) => typeof s?.symbol === "string" && /^[A-Z.]{1,8}c$/.test(s.symbol) && Number.isFinite(s.nav) && s.nav > 0 && s.nav < 1e6,
    )
  : [];
if (!stocks.length) throw new Error("paid response failed validation");
console.log(`${stocks.length} stocks (validated), e.g.`, stocks.slice(0, 3).map((s) => `${s.symbol} $${s.nav.toFixed(2)}`).join(", "));
console.log(`spent this session: $${Number(spent) / 1e6}`);

const rev = await fetch(`${base}/api/x402/revenue?vault=${vault}`).then((r) => r.json());
console.log("revenue box", rev.box, "unswept $" + rev.pending, "last sweep:", rev.sweeps?.at(-1));
