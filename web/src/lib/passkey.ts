"use client";
// Base Account: a passkey smart wallet (Face ID / Touch ID / security key). It is the vault's
// owner; it signs in with SIWE and approves big trades with EIP-712. No seed phrase, no extension.
import { createBaseAccountSDK } from "@base-org/account";
import { numberToHex, toHex, type Address, type Hex } from "viem";
import { CHAIN_ID, typedPlan, type ExecPlan, type Memo } from "./plan-typed";
import {
  createDeviceOwner,
  deviceSendCalls,
  deviceSignMessage,
  deviceSignTypedData,
  savedDevicePasskey,
  signInMessage,
} from "./device-passkey";

/**
 * New Base Accounts only exist on Base mainnet: on Base Sepolia the wallet has no code, and Base's popup
 * refuses transactions and typed signatures (base/account-sdk#363). Say so instead of opening it.
 */
async function assertBaseAccountCanAct(owner: Address) {
  const r = await fetch("https://sepolia.base.org", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getCode", params: [owner, "latest"] }),
  })
    .then((x) => x.json())
    .catch(() => null);
  if (r && (r.result === "0x" || r.result === "0x0")) {
    throw new Error(
      "this vault is owned by a Base Account, and Base Account can't send owner transactions on Base Sepolia yet (a Base bug). Create a new vault with a passkey on this device to change rules or withdraw",
    );
  }
}

/** The device passkey, when it is the one that owns `owner`. */
const deviceFor = (owner: Address) => {
  const d = savedDevicePasskey();
  return d && d.address.toLowerCase() === owner.toLowerCase() ? d : null;
};

const OWNER = "halo.owner";
let sdk: ReturnType<typeof createBaseAccountSDK> | undefined;

function provider() {
  sdk ??= createBaseAccountSDK({
    appName: "HALO",
    appLogoUrl: `${location.origin}/icon-512.png`,
    appChainIds: [CHAIN_ID],
    preference: { telemetry: false }, // its analytics calls are blocked by Brave Shields and only add console errors
  });
  return sdk.getProvider();
}

export const savedOwner = () => localStorage.getItem(OWNER) as Address | null;
export const forgetOwner = () => localStorage.removeItem(OWNER);

/** Fetch the nonce before the tap, so the passkey popup opens straight from the click. */
export const prefetchNonce = () => fetch("/api/auth/nonce", { cache: "no-store" }).then((r) => r.json() as Promise<{ nonce: string }>);

export type PasskeyProof = { address: Address; message: string; signature: Hex };

export async function signInWithPasskey(nonce: string): Promise<PasskeyProof> {
  const p = provider();
  const res = (await p.request({
    method: "wallet_connect",
    params: [{ version: "1", capabilities: { signInWithEthereum: { nonce, chainId: numberToHex(CHAIN_ID) } } }],
  })) as { accounts: { address: Address; capabilities?: { signInWithEthereum?: { message: string; signature: Hex } } }[] };
  const acct = res.accounts[0];
  const siwe = acct.capabilities?.signInWithEthereum;
  if (!siwe || !("message" in siwe)) throw new Error("Passkey sign-in was cancelled.");
  const ok = await fetch("/api/auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address: acct.address, ...siwe }),
  }).then((r) => r.json());
  if (!ok.ok) throw new Error(`Couldn’t verify the passkey sign-in (${ok.error}).`);
  localStorage.setItem(OWNER, acct.address);
  return { address: acct.address, ...siwe };
}

/**
 * Sign in with a passkey made on this device (Touch ID / Face ID), not Base Account. Creates the
 * passkey and its smart wallet the first time.
 */
export async function signInWithDevicePasskey(nonce: string, label: string): Promise<PasskeyProof> {
  const d = savedDevicePasskey() ?? (await createDeviceOwner(label));
  const message = signInMessage(d.address, nonce);
  const signature = await deviceSignMessage(d, message);
  const ok = await fetch("/api/auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address: d.address, message, signature }),
  }).then((r) => r.json());
  if (!ok.ok) throw new Error(`Couldn’t verify the passkey sign-in (${ok.error}).`);
  localStorage.setItem(OWNER, d.address);
  return { address: d.address, message, signature };
}

/** Approve a plan with the passkey (EIP-712 → the vault checks it with ERC-1271). */
export async function signPlanWithPasskey(owner: Address, vault: Address, plan: ExecPlan, memo: Memo): Promise<Hex> {
  const d = deviceFor(owner);
  if (d) return deviceSignTypedData(d, typedPlan(vault, plan, memo) as Parameters<typeof deviceSignTypedData>[1]);
  await assertBaseAccountCanAct(owner);
  const p = provider();
  await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] }).catch(() => {});
  const typed = typedPlan(vault, plan, memo);
  const json = JSON.stringify(
    {
      ...typed,
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "verifyingContract", type: "address" },
        ],
        ...typed.types,
      },
    },
    (_, v) => (typeof v === "bigint" ? v.toString() : v),
  );
  return (await p.request({ method: "eth_signTypedData_v4", params: [owner, json] })) as Hex;
}

/** Plain message signature (EIP-191) from the passkey wallet, e.g. the Base Verify SIWE. */
export async function signMessageWithPasskey(owner: Address, message: string): Promise<Hex> {
  const d = deviceFor(owner);
  if (d) return deviceSignMessage(d, message);
  const p = provider();
  await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] }).catch(() => {});
  return (await p.request({ method: "personal_sign", params: [toHex(message), owner] })) as Hex;
}

/** Connect Base Account (e.g. the wallet you verified with at verify.base.dev) and return its address. */
export async function connectBaseAccount(): Promise<Address> {
  const p = provider();
  const accts = (await p.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accts?.[0]) throw new Error("Base Account connection was cancelled.");
  return accts[0];
}

/** personal_sign with a Base Account (works on Base Sepolia, unlike transactions). */
export async function signWithBaseAccount(address: Address, message: string): Promise<Hex> {
  const p = provider();
  await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] }).catch(() => {});
  return (await p.request({ method: "personal_sign", params: [toHex(message), address] })) as Hex;
}

/**
 * Send calls from the passkey wallet itself (Face ID), for things only the owner may do: change rules,
 * withdraw. Uses EIP-5792 wallet_sendCalls; if NEXT_PUBLIC_PAYMASTER_URL is set, gas is sponsored.
 * Resolves with the transaction hash once it is mined.
 */
export async function sendCallsWithPasskey(owner: Address, calls: { to: Address; data: Hex }[]): Promise<Hex> {
  const d = deviceFor(owner);
  if (d) return deviceSendCalls(d, calls);
  await assertBaseAccountCanAct(owner);
  const p = provider();
  await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] }).catch(() => {});
  const paymaster = process.env.NEXT_PUBLIC_PAYMASTER_URL;
  const res = (await p.request({
    method: "wallet_sendCalls",
    params: [
      {
        version: "2.0.0",
        chainId: numberToHex(CHAIN_ID),
        from: owner,
        atomicRequired: true,
        calls: calls.map((c) => ({ ...c, value: "0x0" })),
        ...(paymaster ? { capabilities: { paymasterService: { url: paymaster } } } : {}),
      },
    ],
  })) as string | { id: string };
  const id = typeof res === "string" ? res : res.id;
  for (let i = 0; i < 90; i++) {
    const s = (await p.request({ method: "wallet_getCallsStatus", params: [id] }).catch(() => null)) as {
      status?: number | string;
      receipts?: { transactionHash: Hex; status?: string }[];
    } | null;
    const hash = s?.receipts?.[0]?.transactionHash;
    if (hash) {
      if (s?.receipts?.[0]?.status === "0x0" || s?.status === 500 || s?.status === 400) throw new Error("The transaction reverted.");
      return hash;
    }
    if (s?.status === 400 || s?.status === 500 || s?.status === 600) throw new Error("The wallet couldn't send it.");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Still waiting for the transaction; check your wallet.");
}
