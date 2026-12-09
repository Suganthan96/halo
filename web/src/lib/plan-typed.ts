// Shared by browser and server: the exact EIP-712 plan HaloVault verifies.
import { encodeAbiParameters, keccak256, toBytes, type Address, type Hex } from "viem";

export type ExecPlan = {
  kind: number;
  stock: Address;
  amount: string;
  minOut: string;
  collateral: string;
  nonce: string;
  deadline: string;
};

export type Memo = {
  headline: string;
  calliope: string;
  seleneVerdict: string;
  selene: string;
  approval: string;
};

export const CHAIN_ID = 84532;

export const planTypes = {
  Plan: [
    { name: "kind", type: "uint8" },
    { name: "stock", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "minOut", type: "uint256" },
    { name: "collateral", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "memoHash", type: "bytes32" },
  ],
} as const;

export function memoHash(m: Memo): Hex {
  const h = (s: string) => keccak256(toBytes(s));
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }],
      [h(m.headline), h(m.calliope), h(m.seleneVerdict), h(m.selene), h(m.approval)],
    ),
  );
}

export function typedPlan(vault: Address, p: ExecPlan, memo: Memo) {
  return {
    domain: { name: "HaloVault", version: "1", chainId: CHAIN_ID, verifyingContract: vault },
    types: planTypes,
    primaryType: "Plan" as const,
    message: {
      kind: p.kind,
      stock: p.stock,
      amount: BigInt(p.amount),
      minOut: BigInt(p.minOut),
      collateral: BigInt(p.collateral),
      nonce: BigInt(p.nonce),
      deadline: BigInt(p.deadline),
      memoHash: memoHash(memo),
    },
  };
}

export function toContractPlan(p: ExecPlan, memo: Memo) {
  return {
    kind: p.kind,
    stock: p.stock,
    amount: BigInt(p.amount),
    minOut: BigInt(p.minOut),
    collateral: BigInt(p.collateral),
    nonce: BigInt(p.nonce),
    deadline: BigInt(p.deadline),
    memoHash: memoHash(memo),
  };
}
