// A buyer agent pays for Calliope's stock brief over x402 (real Circle USDC on Base Sepolia,
// settled by the public x402.org facilitator). The revenue goes to the vault's RevenueBox,
// which the server sweeps into the vault's Morpho loan.
//
//   node --env-file=../contracts/.env scripts/x402-buy.mjs <vault> [baseUrl]
import { wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const vault = process.argv[2];
const base = process.argv[3] || "http://localhost:3000";
if (!vault) throw new Error("usage: x402-buy.mjs <vault> [baseUrl]");

const pk = process.env.X402_BUYER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY;
const signer = privateKeyToAccount(pk);
const client = new x402Client();
client.register("eip155:84532", new ExactEvmScheme(signer));
const pay = wrapFetchWithPayment(fetch, client);
const http = new x402HTTPClient(client);

console.log(`buyer ${signer.address} → ${base}/api/x402/brief?vault=${vault}`);
const res = await pay(`${base}/api/x402/brief?vault=${vault}`);
const result = await http.processResponse(res);
console.log("status", res.status, "payment", result.paymentStatus, result.header?.transaction ?? "");
const body = result.body ?? (await res.json().catch(() => null));
if (body?.stocks) console.log(`${body.agent}: ${body.stocks.length} stocks, e.g.`, body.stocks.slice(0, 3).map((s) => `${s.symbol} $${s.nav?.toFixed(2)}`).join(", "));
else console.log(body);

const rev = await fetch(`${base}/api/x402/revenue?vault=${vault}`).then((r) => r.json());
console.log("revenue box", rev.box, "unswept $" + rev.pending, "sweeps:", rev.sweeps);
