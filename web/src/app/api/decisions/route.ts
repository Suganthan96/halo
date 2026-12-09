import { isAddress, type Address } from "viem";
import { readDecisions } from "@/lib/decisions";

export async function GET(req: Request) {
  const v = new URL(req.url).searchParams.get("vault");
  if (!v || !isAddress(v)) return Response.json({ error: "vault required" }, { status: 400 });
  return Response.json(await readDecisions(v as Address));
}
