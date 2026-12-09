"use client";
// The device approval key lives only in this browser. It signs your approvals (EIP-712); it can't move
// money by itself — the vault also needs Calliope's send and Selene's signature, and checks your rules.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { typedPlan, type ExecPlan, type Memo } from "./plan-typed";

const KEY = "halo.approvalKey";
const VAULT = "halo.vault";

export function deviceAccount() {
  let pk = localStorage.getItem(KEY) as Hex | null;
  if (!pk) {
    pk = generatePrivateKey();
    localStorage.setItem(KEY, pk);
  }
  return privateKeyToAccount(pk);
}

export type SavedVault = { address: Address; name: string };

export function savedVault(): SavedVault | null {
  try {
    return JSON.parse(localStorage.getItem(VAULT) ?? "null");
  } catch {
    return null;
  }
}

export function saveVault(v: SavedVault | null) {
  if (v) localStorage.setItem(VAULT, JSON.stringify(v));
  else localStorage.removeItem(VAULT);
}

export async function signPlan(vault: Address, plan: ExecPlan, memo: Memo) {
  return deviceAccount().signTypedData(typedPlan(vault, plan, memo));
}
