"use client";
// Device passkey owner: a passkey made by this device (Touch ID on a Mac, Face ID on an iPhone,
// synced by iCloud Keychain or Google Password Manager) controls an open-source Coinbase Smart Wallet
// (v1, already deployed on Base Sepolia). That wallet owns the vault. Base Sepolia checks the
// passkey's P-256 signatures on chain, so no Base Account popup is involved.
//
// - Signatures (sign-in, big-trade approval): ERC-1271 from the smart wallet.
// - Owner transactions (rules, withdraw): an ERC-4337 user operation signed with the passkey;
//   HALO relays it through the EntryPoint and pays the gas.
import { createPublicClient, http, type Address, type Hex, type TypedDataDefinition } from "viem";
import { baseSepolia } from "viem/chains";
import { createWebAuthnCredential, toCoinbaseSmartAccount, toWebAuthnAccount } from "viem/account-abstraction";

const STORE = "halo.devicePasskey";
export type DevicePasskey = { address: Address; publicKey: Hex; id: string };

const client = createPublicClient({ chain: baseSepolia, transport: http() });

export function savedDevicePasskey(): DevicePasskey | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    return null;
  }
}

function save(d: DevicePasskey) {
  localStorage.setItem(STORE, JSON.stringify(d));
}

export function forgetDevicePasskey() {
  localStorage.removeItem(STORE);
}

/** An empty credential id lets the device show its own passkey picker (any synced device works). */
function account(d: Pick<DevicePasskey, "publicKey" | "id"> & { address?: Address }) {
  const owner = toWebAuthnAccount({ credential: { id: d.id, publicKey: d.publicKey } });
  return toCoinbaseSmartAccount({ client, owners: [owner], version: "1", ...(d.address ? { address: d.address } : {}) });
}

/** Make a new passkey on this device and the smart wallet it controls (deployed by HALO, gas paid). */
export async function createDeviceOwner(label: string): Promise<DevicePasskey> {
  // "platform" = this computer's own authenticator (Touch ID on a Mac), not a phone or security key.
  const cred = await createWebAuthnCredential({
    name: `HALO ${label}`.trim(),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
  });
  const acct = await account({ id: cred.id, publicKey: cred.publicKey });
  const d: DevicePasskey = { address: acct.address, publicKey: cred.publicKey, id: cred.id };
  const code = await client.getCode({ address: d.address });
  if (!code || code === "0x") {
    const { factoryData } = await acct.getFactoryArgs();
    const r = await fetch("/api/owner-op", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "deploy", factoryData, address: d.address }),
    }).then((x) => x.json());
    if (!r.ok) throw new Error(r.error ?? "Couldn't create your passkey wallet.");
  }
  save(d);
  return d;
}

/**
 * On another device: if this vault's owner is a passkey smart wallet, read its public key from the
 * chain so the synced passkey on this device can sign for it.
 */
export async function adoptDeviceOwner(owner: Address): Promise<DevicePasskey | null> {
  const cur = savedDevicePasskey();
  if (cur?.address.toLowerCase() === owner.toLowerCase()) return cur;
  try {
    const raw = (await client.readContract({
      address: owner,
      abi: [{ type: "function", name: "ownerAtIndex", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "bytes" }] }],
      functionName: "ownerAtIndex",
      args: [0n],
    })) as Hex;
    if (raw.length !== 2 + 128) return null; // 64-byte P-256 key = passkey owner
    const d: DevicePasskey = { address: owner, publicKey: raw, id: "" };
    save(d);
    return d;
  } catch {
    return null;
  }
}

export async function deviceSignMessage(d: DevicePasskey, message: string): Promise<Hex> {
  return (await account(d)).signMessage({ message });
}

export async function deviceSignTypedData(d: DevicePasskey, typed: TypedDataDefinition): Promise<Hex> {
  return (await account(d)).signTypedData(typed as Parameters<Awaited<ReturnType<typeof account>>["signTypedData"]>[0]);
}

/** Owner transaction: a user operation signed with the passkey; HALO relays it. Resolves with the tx hash. */
export async function deviceSendCalls(d: DevicePasskey, calls: { to: Address; data: Hex }[]): Promise<Hex> {
  const acct = await account(d);
  const userOp = {
    sender: acct.address,
    nonce: await acct.getNonce(),
    initCode: "0x" as Hex,
    callData: await acct.encodeCalls(calls.map((c) => ({ to: c.to, data: c.data, value: 0n }))),
    callGasLimit: 600_000n,
    verificationGasLimit: 900_000n,
    preVerificationGas: 60_000n,
    maxFeePerGas: 0n, // HALO pays the gas, so the wallet pays nothing back
    maxPriorityFeePerGas: 0n,
    paymasterAndData: "0x" as Hex,
  };
  const signature = await acct.signUserOperation({ ...userOp, signature: "0x", chainId: baseSepolia.id });
  const r = await fetch("/api/owner-op", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      { type: "userop", userOp: { ...userOp, signature } },
      (_, v) => (typeof v === "bigint" ? v.toString() : v),
    ),
  }).then((x) => x.json());
  if (!r.ok) throw new Error(r.error ?? "The transaction failed.");
  return r.txHash as Hex;
}

/** The sign-in message the server checks (same shape as Base Account's SIWE). */
export function signInMessage(address: Address, nonce: string) {
  return [
    `${location.host} wants you to sign in with your Ethereum account:`,
    address,
    "",
    "Sign in to HALO with your device passkey.",
    "",
    `URI: ${location.origin}`,
    "Version: 1",
    `Chain ID: ${baseSepolia.id}`,
    `Nonce: ${nonce}`,
    `Issued At: ${new Date().toISOString()}`,
  ].join("\n");
}
