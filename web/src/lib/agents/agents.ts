// Calliope (Groq) proposes; Selene (OpenRouter) checks with the code checklist and decides.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { VaultState } from "../vault";
import { LOAN_TICKERS, TICKERS } from "../chain";
import { marketStatus } from "../market";
import { chatJson } from "./llm";
import { corporateActionHold } from "../stocks";
import { runChecks, type CheckResult, type Intent } from "./checks";
import type { ExecPlan } from "../plan-typed";

export type HistoryTurn = { who: "you" | "calliope" | "selene"; text: string };

type CalliopeOut = {
  say: string;
  proposal?: { action: Intent["action"]; ticker?: string; amount_usd?: number; why?: string } | null;
};

type SeleneOut = { verdict: "AGREE" | "AMEND" | "REJECT"; amount_usd?: number; say: string };

export type Verdict = "AGREE" | "AMEND" | "REJECT";

export type Debate = {
  calliope: string;
  selene: string;
  verdict?: Verdict;
  check?: CheckResult;
  models: { calliope: string; selene?: string };
};

function snapshot(s: VaultState) {
  const held = s.holdings
    .filter((h) => h.value > 0.005 || h.debt > 0)
    .map(
      (h) =>
        `${h.ticker}: ${(h.units + h.collateral).toFixed(5)} sh = $${h.value.toFixed(2)} (${((h.value / Math.max(s.total, 1e-9)) * 100).toFixed(1)}%)` +
        (h.debt > 0 ? `, loan $${h.debt.toFixed(2)} at ${(h.ltv * 100).toFixed(0)}% LTV` : ""),
    );
  const prices = s.holdings
    .map((h) => `${h.ticker} $${h.price.toFixed(2)}${h.fresh ? "" : " (stale)"}`)
    .join(", ");
  const m = marketStatus();
  return [
    `Vault ${s.name}. Cash $${s.usdc.toFixed(2)} USDC. Total $${s.total.toFixed(2)}, loans $${s.debt.toFixed(2)}.`,
    held.length ? `Holdings: ${held.join("; ")}.` : "Holdings: none yet.",
    `Prices (live NAV per token): ${prices}.`,
    LOAN_TICKERS.length === TICKERS.length
      ? "Can borrow against (Morpho): every stock in the prices list."
      : `Can borrow against (Morpho): ${LOAN_TICKERS.join(", ")}.`,
    `Rules: max trade $${s.rules.maxTradeUsd}, max per day $${s.rules.maxDailyUsd} ($${s.dailyLeft.toFixed(2)} left), max ${s.rules.maxPositionPct}% in one stock, max loan ${s.rules.maxLtvPct}% LTV, passkey above $${s.rules.passkeyAboveUsd}.`,
    `US market is ${m.open ? "open" : "closed"}.`,
  ].join("\n");
}

const CALLIOPE_SYSTEM = `You are Calliope, one of two AI agents inside HALO, a voice app that manages a user's tokenized US stocks on Base.
You find ideas and PROPOSE. Selene, the other agent, checks every proposal against the user's rules before anything happens, and the user must approve. You never claim something is done.
Speak like a friendly, sharp broker in someone's earbuds: 1–2 short sentences, plain words, no markdown, no lists, say numbers simply ("twenty dollars").
If the user asks for an action (buy, sell, borrow, repay, protect a loan, invest, rebalance), propose ONE concrete action. Amounts in US dollars. If the user names an amount, propose EXACTLY that amount, even if it breaks a limit: never shrink it yourself, because Selene checks the limits and tells the user why she lowers it. If they don't give an amount, pick a sensible small one that fits their rules.
Actions: BUY (spend USDC on a stock), SELL (sell a stock for USDC), BORROW (borrow USDC against a stock without selling it), REPAY (pay back a loan), PROTECT (sell part of loan collateral to lower a risky loan), NONE (just talk).
Only use tickers that appear in the prices list.
Reply ONLY with JSON: {"say": string, "proposal": null | {"action": "BUY"|"SELL"|"BORROW"|"REPAY"|"PROTECT", "ticker": string, "amount_usd": number, "why": string}}`;

const SELENE_SYSTEM = `You are Selene, the second AI agent inside HALO. Calliope proposes; you CHECK and decide. You protect the user's money.
You receive Calliope's proposal and the results of HALO's rule checks computed in code. Those numbers are facts: never ignore a failed check and never allow more than "allowed_usd".
Decide:
- AGREE if it is sensible and within the rules,
- AMEND with a smaller amount_usd if the amount should be lower (it must be <= allowed_usd),
- REJECT if any check failed, or it is unwise (explain why in one line).
Speak to the user directly, 1–2 short sentences, plain words, no markdown, say numbers simply. Mention the key reason (e.g. which limit).
Reply ONLY with JSON: {"verdict": "AGREE"|"AMEND"|"REJECT", "amount_usd": number, "say": string}`;

export async function debate(text: string, state: VaultState, history: HistoryTurn[]): Promise<Debate> {
  const ctx = snapshot(state);
  const past = history.slice(-6).map((h) => ({
    role: h.who === "you" ? ("user" as const) : ("assistant" as const),
    content: h.who === "you" ? h.text : `[${h.who}] ${h.text}`,
  }));
  const c = await chatJson<CalliopeOut>("calliope", [
    { role: "system", content: `${CALLIOPE_SYSTEM}\n\nCurrent state:\n${ctx}` },
    ...past,
    { role: "user", content: text },
  ]);
  const calliopeSay = String(c.data.say ?? "").trim() || "Let me think about that.";
  const p = c.data.proposal;

  if (!p || !p.action || p.action === "NONE") {
    // Selene still answers after Calliope, briefly.
    const s = await chatJson<{ say: string }>("selene", [
      {
        role: "system",
        content:
          "You are Selene, the careful second agent in HALO. Calliope just answered the user. Add ONE short sentence only if it adds a useful caution or fact; otherwise say a very short acknowledgement. Plain words. Reply JSON {\"say\": string}.",
      },
      { role: "user", content: `State:\n${ctx}\n\nUser: ${text}\nCalliope: ${calliopeSay}` },
    ]).catch(() => ({ data: { say: "I'm here if you want me to check anything." }, model: "fallback" }));
    return { calliope: calliopeSay, selene: s.data.say, models: { calliope: c.model, selene: s.model } };
  }

  const sym = `${String(p.ticker ?? "").toUpperCase().replace(/C$/, "")}c`;
  const hold = await corporateActionHold(sym).catch(() => undefined);
  const check = runChecks(
    state,
    { action: p.action, ticker: p.ticker, amount_usd: Number(p.amount_usd) || 0 },
    { hold: hold?.description.toLowerCase() },
  );
  if (!check) return { calliope: calliopeSay, selene: "Nothing to check.", models: { calliope: c.model } };

  const codeVerdict: Verdict = check.blockers.length
    ? "REJECT"
    : check.requestedUsd > 0 && check.usd < check.requestedUsd - 0.005
      ? "AMEND"
      : "AGREE";

  let verdict: Verdict = codeVerdict;
  let say = "";
  let model: string | undefined;
  try {
    const s = await chatJson<SeleneOut>("selene", [
      { role: "system", content: SELENE_SYSTEM },
      {
        role: "user",
        content: JSON.stringify({
          user_said: text,
          calliope: { say: calliopeSay, ...p },
          state: ctx,
          checks: check.checks.map((x) => ({ ok: x.ok, detail: x.detail })),
          allowed_usd: Number(check.allowedUsd.toFixed(2)),
          after_limits_usd: Number(check.usd.toFixed(2)),
          facts: check.facts,
        }),
      },
    ]);
    model = s.model;
    say = String(s.data.say ?? "").trim();
    // Selene may only be stricter than the code.
    if (codeVerdict === "REJECT" || s.data.verdict === "REJECT") verdict = "REJECT";
    else {
      const amt = Number(s.data.amount_usd);
      if (s.data.verdict === "AMEND" && amt > 0 && amt < check.usd - 0.005) {
        rescale(check, amt);
        verdict = "AMEND";
      } else verdict = codeVerdict;
    }
  } catch {
    model = "rules-only";
  }
  if (!say) {
    say =
      verdict === "REJECT"
        ? `I can't agree: ${check.blockers[0] ?? "it breaks your rules"}`
        : verdict === "AMEND"
          ? `Your rules allow ${money(check.usd)} here, not ${money(check.requestedUsd)}, so I'd make it ${money(check.usd)}.`
          : "That fits your rules. I agree.";
  }
  return { calliope: calliopeSay, selene: say, verdict, check, models: { calliope: c.model, selene: model } };
}

/** Lower the plan to `amountUsd` (Selene's AMEND), keeping units/minOut consistent. */
function rescale(check: CheckResult, amountUsd: number) {
  if (!check.plan || check.usd <= 0) return;
  const f = amountUsd / check.usd;
  const scale = (v: string) => ((BigInt(v) * BigInt(Math.floor(f * 1e6))) / 1_000_000n).toString();
  check.plan.amount = scale(check.plan.amount);
  check.plan.minOut = scale(check.plan.minOut);
  check.usd = amountUsd;
  check.headline = check.headline.replace(/\$[\d.]+/, `$${amountUsd < 10 ? amountUsd.toFixed(2) : amountUsd.toFixed(0)}`);
}

// ---------------------------------------------------------------- tickets
// The approved plan travels through the browser; this HMAC proves the server (Selene) produced it.

export type Ticket = {
  vault: string;
  plan: ExecPlan;
  needsPasskey: boolean;
  headline: string;
  calliope: string;
  verdict: Verdict;
  selene: string;
  expiresAt: number;
};

function secret() {
  const s = process.env.SELENE_PRIVATE_KEY;
  if (!s) throw new Error("SELENE_PRIVATE_KEY missing");
  return createHmac("sha256", s).update("halo-ticket-v1").digest();
}

export function sealTicket(t: Ticket) {
  const body = Buffer.from(JSON.stringify(t)).toString("base64url");
  const mac = createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function openTicket(token: string): Ticket {
  const [body, mac] = token.split(".");
  if (!body || !mac) throw new Error("bad ticket");
  const want = createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw new Error("ticket signature invalid");
  const t = JSON.parse(Buffer.from(body, "base64url").toString()) as Ticket;
  if (Date.now() > t.expiresAt) throw new Error("This proposal expired. Ask again.");
  return t;
}

/** "$0.28" → "28 cents", "$12.5" → "12 dollars 50", for speech. */
function money(usd: number) {
  if (usd < 1) return `${Math.round(usd * 100)} cents`;
  const d = Math.floor(usd);
  const c = Math.round((usd - d) * 100);
  return c ? `${d} dollars ${c}` : `${d} dollars`;
}
