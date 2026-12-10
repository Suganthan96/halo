import { decodeFunctionData, isAddress, parseAbi, parseEventLogs, zeroAddress, type Address, type Hex } from "viem";
import { entryPoint06Abi, entryPoint06Address } from "viem/account-abstraction";
import { calliopeWallet, client, dep } from "@/lib/chain";
import { haloFactoryAbi } from "@/lib/abi";

/**
 * Device passkey owners (see lib/device-passkey.ts):
 *  POST { type: "deploy", factoryData, address }  → creates the passkey's Coinbase Smart Wallet (v1 factory).
 *  POST { type: "userop", userOp }                 → relays an owner operation the passkey signed, through
 *       the ERC-4337 EntryPoint v0.6. Only for wallets that own a HALO vault; gas is capped; HALO pays.
 * The wallet itself checks the passkey signature, so the relayer can't change what the owner signed.
 */
const CSW_FACTORY = "0x0ba5ed0c6aa8c49038f819e587e2633c4a9f428a" as Address;
const factoryAbi = parseAbi(["function createAccount(bytes[] owners, uint256 nonce) payable returns (address)"]);
const MAX_GAS = 1_500_000n;

type Op = {
  sender: Address;
  nonce: string;
  initCode: Hex;
  callData: Hex;
  callGasLimit: string;
  verificationGasLimit: string;
  preVerificationGas: string;
  maxFeePerGas: string;
  maxPriorityFeePerGas: string;
  paymasterAndData: Hex;
  signature: Hex;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { type?: string; factoryData?: Hex; address?: string; userOp?: Op };
  const w = calliopeWallet();
  try {
    if (body.type === "deploy") {
      if (!body.factoryData || !body.address || !isAddress(body.address)) return bad("missing factoryData/address");
      const { functionName, args } = decodeFunctionData({ abi: factoryAbi, data: body.factoryData });
      // One 64-byte passkey owner, nonce 0: exactly what the app creates.
      if (functionName !== "createAccount" || args[0].length !== 1 || args[0][0].length !== 2 + 128 || args[1] !== 0n) {
        return bad("unexpected wallet setup");
      }
      const existing = await client.getCode({ address: body.address });
      if (existing && existing !== "0x") return Response.json({ ok: true, address: body.address });
      const hash = await w.sendTransaction({ to: CSW_FACTORY, data: body.factoryData });
      await client.waitForTransactionReceipt({ hash });
      const code = await client.getCode({ address: body.address });
      if (!code || code === "0x") return bad("wallet address mismatch");
      return Response.json({ ok: true, address: body.address, txHash: hash });
    }

    if (body.type === "userop" && body.userOp) {
      const o = body.userOp;
      const op = {
        sender: o.sender,
        nonce: BigInt(o.nonce),
        initCode: o.initCode,
        callData: o.callData,
        callGasLimit: BigInt(o.callGasLimit),
        verificationGasLimit: BigInt(o.verificationGasLimit),
        preVerificationGas: BigInt(o.preVerificationGas),
        maxFeePerGas: BigInt(o.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(o.maxPriorityFeePerGas),
        paymasterAndData: o.paymasterAndData,
        signature: o.signature,
      };
      if (!isAddress(op.sender)) return bad("bad sender");
      if (op.initCode !== "0x" || op.paymasterAndData !== "0x") return bad("unsupported operation");
      if (op.maxFeePerGas !== 0n || op.maxPriorityFeePerGas !== 0n) return bad("gas price must be 0 (HALO pays)");
      if (op.callGasLimit > MAX_GAS || op.verificationGasLimit > MAX_GAS || op.preVerificationGas > 200_000n) return bad("gas too high");
      const vault = await client.readContract({ address: dep.factory, abi: haloFactoryAbi, functionName: "vaultOfOwner", args: [op.sender] });
      if (vault === zeroAddress) return bad("this wallet doesn't own a HALO vault");

      const { request } = await client.simulateContract({
        account: w.account,
        address: entryPoint06Address,
        abi: entryPoint06Abi,
        functionName: "handleOps",
        args: [[op], w.account.address],
        gas: 3_000_000n,
      });
      const hash = await w.writeContract(request);
      const receipt = await client.waitForTransactionReceipt({ hash });
      const ev = parseEventLogs({ abi: entryPoint06Abi, logs: receipt.logs, eventName: "UserOperationEvent" })[0];
      if (!ev?.args.success) return Response.json({ ok: false, error: "The vault refused it.", txHash: hash });
      return Response.json({ ok: true, txHash: hash });
    }
    return bad("unknown request");
  } catch (e) {
    const m = (e as { shortMessage?: string; message?: string }).shortMessage ?? (e as Error).message ?? "failed";
    return Response.json({ ok: false, error: m.split("\n")[0] }, { status: 200 });
  }
}

const bad = (error: string) => Response.json({ ok: false, error }, { status: 400 });
