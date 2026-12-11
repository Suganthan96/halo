import { after } from "next/server";
import { isAddress, type Address } from "viem";
import { mirrorPrices, oldestPriceAt, usMarketOpen } from "@/lib/mirror";
import { debate, sealTicket, type HistoryTurn } from "@/lib/agents/agents";
import { agentsConfigured } from "@/lib/agents/llm";
import { readVault } from "@/lib/vault";
import { readDecisions } from "@/lib/decisions";
import { logSeleneRejection } from "@/lib/rejections";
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

  after(refreshPricesIfDue);
  try {
    const vault = body.vault as Address;
    const [state, log] = await Promise.all([
      readVault(vault),
      readDecisions(vault, 12).then((r) => r.decisions).catch(() => []),
    ]);
    const d = await debate(text, state, (body.history ?? []).slice(-8), log);
    const res: TalkResponse = {
      turns: [
        { agent: "calliope", text: d.calliope },
        { agent: "selene", text: d.selene, ...(d.sources?.length ? { sources: d.sources } : {}) },
      ],
      models: d.models,
    };
    if (d.owner) {
      res.ownerAction = { kind: d.owner.kind, headline: d.owner.headline, facts: d.owner.facts, vault, call: d.owner.call };
    }
    const c = d.check;
    if (d.verdict === "REJECT" && c?.headline) {
      // Selene's "no" goes on chain too: <n>-rejected.basetest.eth. After the reply, so the voice isn't slowed.
      after(() => logSeleneRejection(vault, c.headline, d.selene).catch((e) => console.error("reject log", (e as Error).message)));
    }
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
    if (d.basket?.length && d.verdict && d.verdict !== "REJECT") {
      // One approval, several plans: consecutive nonces, each with its own sealed ticket and Selene re-check.
      const execs = d.basket.map((c, i) => {
        const plan = {
          ...c.plan!,
          nonce: (state.nonce + BigInt(i)).toString(),
          deadline: String(Math.floor(Date.now() / 1000) + APPROVAL_SECONDS + 60 + 45 * i),
        };
        const memo = { headline: c.headline, calliope: d.calliope, seleneVerdict: d.verdict!, selene: d.selene };
        const ticket = sealTicket({
          vault,
          plan,
          needsPasskey: c.needsPasskey,
          headline: c.headline,
          calliope: d.calliope,
          verdict: d.verdict!,
          selene: d.selene,
          expiresAt: Date.now() + (APPROVAL_SECONDS + 30 + 45 * i) * 1000,
        });
        return { vault, plan, memo, ticket };
      });
      const total = d.basket.reduce((a, c) => a + c.usd, 0);
      res.proposal = {
        id: crypto.randomUUID(),
        kind: d.rebalance ? d.basket[0].kind : "BUY",
        headline: d.rebalance
          ? `REBALANCE · ${d.basket.length} STEPS`
          : `BUY ${d.basket.length} STOCKS $${total.toFixed(2)}`,
        reason: d.selene,
        facts: d.basket.map((c) => ({
          label: d.rebalance ? `${c.kind === "SELL" ? "Sell" : "Buy"} ${c.ticker}` : c.ticker,
          value: `$${c.usd.toFixed(2)}`,
        })),
        needsPasskey: d.basket.some((c) => c.needsPasskey),
        verdict: d.verdict,
        exec: execs[0],
        more: execs.slice(1),
      };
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

let refreshing: Promise<unknown> | null = null;
/** Keeps prices fresh without a frequent scheduler: after a reply, refresh if the sampled feeds are getting old
 * (30 min while the US market is open, 6 h while it is closed). Runs at most once at a time per server. */
async function refreshPricesIfDue() {
  if (refreshing || !process.env.MIRROR_PRIVATE_KEY) return;
  const oldest = await oldestPriceAt(["NVDA", "AAPL", "AAL", "PLTR"]).catch(() => 0);
  const age = Date.now() / 1000 - oldest;
  if (age < (usMarketOpen() ? 30 * 60 : 6 * 3600)) return;
  refreshing = mirrorPrices().catch((e) => console.error("mirror", (e as Error).message)).finally(() => (refreshing = null));
  await refreshing;
}
