import { isAddress, type Address } from "viem";
import { debate, sealTicket, type HistoryTurn } from "@/lib/agents/agents";
import { agentsConfigured } from "@/lib/agents/llm";
import { readVault } from "@/lib/vault";
import type { Proposal, TalkResponse } from "@/lib/types";

const APPROVAL_SECONDS = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { text?: string; vault?: string; history?: HistoryTurn[] };
  const text = (body.text ?? "").trim().slice(0, 500);
  if (!text) return Response.json({ turns: [{ agent: "calliope", text: "I didn't catch that." }] } satisfies TalkResponse);

  if (!agentsConfigured()) {
    return Response.json({
      preview: true,
      turns: [
        { agent: "calliope", text: `I heard: ${text}.` },
        { agent: "selene", text: "The AI keys aren't configured on this server yet." },
      ],
    } satisfies TalkResponse);
  }
  if (!body.vault || !isAddress(body.vault)) {
    return Response.json({
      needsVault: true,
      turns: [
        { agent: "calliope", text: "Let's set up your vault first, it takes one tap." },
        { agent: "selene", text: "Then you can fund it with test USDC and we'll get started." },
      ],
    } satisfies TalkResponse);
  }

  try {
    const vault = body.vault as Address;
    const state = await readVault(vault);
    const d = await debate(text, state, (body.history ?? []).slice(-8));
    const res: TalkResponse = {
      turns: [
        { agent: "calliope", text: d.calliope },
        { agent: "selene", text: d.selene },
      ],
      models: d.models,
    };
    const c = d.check;
    if (c) res.checks = c.checks.map(({ label, ok, detail }) => ({ label, ok, detail }));
    if (c?.plan && d.verdict && d.verdict !== "REJECT") {
      const plan = {
        ...c.plan,
        nonce: state.nonce.toString(),
        deadline: String(Math.floor(Date.now() / 1000) + APPROVAL_SECONDS + 60),
      };
      const memo = { headline: c.headline, calliope: d.calliope, seleneVerdict: d.verdict, selene: d.selene };
      const ticket = sealTicket({
        vault,
        plan,
        needsPasskey: c.needsPasskey,
        headline: c.headline,
        calliope: d.calliope,
        verdict: d.verdict,
        selene: d.selene,
        expiresAt: Date.now() + (APPROVAL_SECONDS + 30) * 1000,
      });
      const proposal: Proposal = {
        id: crypto.randomUUID(),
        kind: c.kind,
        headline: c.headline,
        reason: d.selene,
        facts: c.facts,
        needsPasskey: c.needsPasskey,
        verdict: d.verdict,
        exec: { vault, plan, memo, ticket },
      };
      res.proposal = proposal;
    }
    return Response.json(res);
  } catch (e) {
    console.error("talk", e);
    return Response.json({
      turns: [
        { agent: "calliope", text: "Sorry, I couldn't reach my tools just now." },
        { agent: "selene", text: "Nothing happened to your money. Try again in a moment." },
      ],
    } satisfies TalkResponse);
  }
}
