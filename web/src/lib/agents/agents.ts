// Calliope (Groq) proposes; Selene (OpenRouter) checks with the code checklist and decides.
import { createHmac, timingSafeEqual } from "node:crypto";
import { ASK, BID, type Holding, type VaultState } from "../vault";
import { LOAN_TICKERS, TICKERS } from "../chain";
import { marketStatus } from "../market";
import { chatJson, researchWeb, type Source } from "./llm";
import { corporateActionHold } from "../stocks";
import { runChecks, type CheckResult, type Intent } from "./checks";
import type { ExecPlan } from "../plan-typed";
import { rulesAction, withdrawAction, type OwnerAction, type RuleChanges } from "./owner-actions";

export type HistoryTurn = { who: "you" | "calliope" | "selene"; text: string };

type CalliopeOut = {
  say: string;
  proposal?: {
    action: Intent["action"] | "RULES" | "WITHDRAW" | "REBALANCE" | "RESEARCH";
    topic?: string;
    ticker?: string;
    amount_usd?: number;
    all?: boolean;
    rules?: RuleChanges;
    basket?: { ticker: string; amount_usd: number }[];
    targets?: Record<string, number>;
    why?: string;
  } | null;
};

type SeleneOut = { verdict: "AGREE" | "AMEND" | "REJECT"; amount_usd?: number; say: string };

export type Verdict = "AGREE" | "AMEND" | "REJECT";

export type Debate = {
  calliope: string;
  selene: string;
  verdict?: Verdict;
  check?: CheckResult;
  /** Owner-only action (rules, withdraw): sent from the user's passkey wallet */
  owner?: OwnerAction;
  /** Several buys from one request ("invest $1 in AI"), each checked in code, approved once */
  basket?: CheckResult[];
  /** The basket is a rebalance (sells first, then buys) */
  rebalance?: boolean;
  /** Web pages Selene's research used (RESEARCH answers) */
  sources?: Source[];
  models: { calliope: string; selene?: string };
};

function snapshot(s: VaultState) {
  const held = s.holdings
    .filter((h) => h.value > 0.005 || h.debt >= 0.005)
    .map(
      (h) =>
        `${h.ticker}: ${(h.units + h.collateral).toFixed(5)} sh = $${h.value.toFixed(2)} (${((h.value / Math.max(s.total, 1e-9)) * 100).toFixed(1)}%)` +
        (h.debt >= 0.005 ? `, loan $${h.debt.toFixed(2)} at ${(h.ltv * 100).toFixed(0)}% LTV` : ""),
    );
  const prices = s.holdings
    .map((h) => `${h.ticker} $${h.price.toFixed(2)}${h.fresh ? "" : " (stale)"}`)
    .join(", ");
  const m = marketStatus();
  return [
    `Vault ${s.name}. Cash $${s.usdc.toFixed(2)} USDC. Total $${s.total.toFixed(2)}, loans $${(s.debt < 0.005 ? 0 : s.debt).toFixed(2)}.`,
    held.length ? `Holdings: ${held.join("; ")}.` : "Holdings: none yet.",
    `Prices (live NAV per token): ${prices}.`,
    LOAN_TICKERS.length === TICKERS.length
      ? "Can borrow against (Morpho): every stock in the prices list."
      : `Can borrow against (Morpho): ${LOAN_TICKERS.join(", ")}.`,
    `Rules: max trade $${s.rules.maxTradeUsd}, max per day $${s.rules.maxDailyUsd} ($${s.dailyLeft.toFixed(2)} left), max ${s.rules.maxPositionPct}% in one stock, max loan ${s.rules.maxLtvPct}% LTV, passkey above $${s.rules.passkeyAboveUsd}.`,
    `US market is ${m.open ? "open" : "closed"}.`,
  ].join("\n");
}

export type PastDecision = { name: string; time: number; headline: string; calliope: string; verdict: string; selene: string; approval: string; result: string };

/** The vault's decision log (Basenames), so the agents can answer "why did we buy Nvidia?" from the record. */
function pastText(log: PastDecision[]) {
  if (!log.length) return "";
  const lines = log.map(
    (d) =>
      `- ${d.name} (${new Date(d.time * 1000).toUTCString().slice(0, 16)}): ${d.headline}. Calliope said: "${d.calliope}". Selene ${d.verdict}: "${d.selene}". Approved by ${d.approval}. Result: ${d.result}.`,
  );
  return `\nPast decisions, newest first (on chain as Basenames; quote them when asked why something happened):\n${lines.join("\n")}`;
}

const CALLIOPE_SYSTEM = `You are Calliope, one of two AI agents inside HALO, a voice app that manages a user's tokenized US stocks on Base.
You find ideas and PROPOSE. Selene, the other agent, checks every proposal against the user's rules before anything happens, and the user must approve. You never claim something is done.
Speak like a friendly, sharp broker in someone's earbuds: 1–2 short sentences, plain words, no markdown, no lists, say numbers simply ("twenty dollars").
STAY ON TOPIC: you only talk about stocks, markets, and this user's vault (holdings, cash, loans, rules, past decisions). For anything else (weather, apps, coding, general chat) use action "NONE" and say in one short sentence that you only help with their stocks.
Speech-to-text often mishears: "app", "stuck", "stop", "stalk" in a buying question almost always mean "stock" ("best app to buy" = "best stock to buy"). Ticker-like words (AAPL, NVDA) are stocks. "India", "in video", "and video", "envy dia" usually mean Nvidia (NVDA): "buy one in India" = "buy one dollar of Nvidia". "a man's on" = Amazon. Pick the tradable stock that sounds closest.
QUESTIONS ARE NOT ORDERS. If the user asks for an opinion, a recommendation, news or research ("which is the best stock to buy now?", "is Nvidia a good buy?", "what's happening with Apple?", "compare AMD and Nvidia"), use action "RESEARCH" with "topic": a short web search query (include tickers and "stock"). Selene then researches the web and answers with sources. Say you'll have Selene look into it. Never propose a trade for a question.
Only if the user clearly tells you to act ("buy two dollars of AMD", "sell my Apple", "borrow five dollars") propose ONE concrete action. Amounts in US dollars. If the user names an amount, propose EXACTLY that amount, even if it breaks a limit: never shrink it yourself, because Selene checks the limits and tells the user why she lowers it. If they don't give an amount, pick a sensible small one that fits their rules.
Actions: RESEARCH (Selene researches a question on the web, nothing is traded), BUY (spend USDC on a stock), SELL (sell a stock for USDC), BORROW (borrow USDC against a stock without selling it), REPAY (pay back a loan), PROTECT (sell part of loan collateral to lower a risky loan), RULES (change the user's own limits), WITHDRAW (send USDC cash from the vault to the user's wallet), NONE (just talk).
For several stocks at once ("invest $1 in AI", "spread $2 over big tech"), use action "BUY" with "basket": [{"ticker", "amount_usd"}, ...] (2-5 stocks from the prices list, amounts summing to what the user asked) instead of ticker/amount_usd.
For REBALANCE (the user wants their stocks rebalanced, evened out, or moved to target weights) use action "REBALANCE" with "targets": {"TICKER": percent, ...} if the user named weights (percent of their stocks, summing to 100), or omit targets to split the stocks they already hold equally. HALO computes the sells and buys itself; don't pick amounts.
For RULES put only the limits the user named in "rules": {"max_trade_usd", "max_daily_usd", "max_position_pct", "max_loan_pct", "passkey_above_usd"} (numbers). For WITHDRAW use amount_usd, or "all": true for all the cash. These need the user's Face ID.
Only use tickers that appear in the prices list.
If the user asks about the past ("why did we buy Nvidia?", "what did we do last week?"), answer from the past decisions list: what was proposed, what Selene said and why, how they approved, and the result, and name the record (e.g. 3-calliope.basetest.eth). Don't propose an action for such questions.
Reply ONLY with JSON: {"say": string, "proposal": null | {"action": "RESEARCH"|"BUY"|"SELL"|"BORROW"|"REPAY"|"PROTECT"|"RULES"|"WITHDRAW"|"REBALANCE", "topic": string, "ticker": string, "amount_usd": number, "all": boolean, "rules": object, "basket": [{"ticker": string, "amount_usd": number}], "targets": object, "why": string}}`;

const SELENE_SYSTEM = `You are Selene, the second AI agent inside HALO. Calliope proposes; you CHECK and decide. You protect the user's money.
You receive Calliope's proposal and the results of HALO's rule checks computed in code. Those numbers are facts: never ignore a failed check and never allow more than "allowed_usd".
Decide:
- AGREE if it is sensible and within the rules,
- AMEND with a smaller amount_usd if the amount should be lower (it must be <= allowed_usd),
- REJECT if any check failed, or it is unwise (explain why in one line).
Speak to the user directly, 1–2 short sentences, plain words, no markdown, say numbers simply. Mention the key reason (e.g. which limit).
Reply ONLY with JSON: {"verdict": "AGREE"|"AMEND"|"REJECT", "amount_usd": number, "say": string}`;

/** "which is the best stock to buy?", "is AMD a good buy", "what's up with Apple": asking, not ordering. */
function isQuestion(text: string) {
  const t = text.trim().toLowerCase();
  if (/^(please\s+)?(buy|sell|borrow|repay|invest|put|spend|protect|rebalance|withdraw)\b/.test(t)) return false;
  return (
    t.endsWith("?") ||
    /^(which|what|whats|what's|should|is|are|any|how|why|when|tell me|recommend|suggest|compare|do you think|can you (research|check|look))\b/.test(t) ||
    /\b(best|recommend|worth it|good buy|news|research|outlook|opinion)\b/.test(t)
  );
}

/** Selene researches the question on the web and answers with the pages she used. Nothing is traded. */
async function research(question: string, topic: string, state: VaultState, calliopeSay: string, calliopeModel: string): Promise<Debate> {
  const tickers = state.holdings.map((h) => `${h.ticker} $${h.price.toFixed(2)}`).join(", ");
  const vault = snapshot(state);
  try {
    const r = await researchWeb([
      {
        role: "system",
        content: `You are Selene, the careful research agent in HALO, a voice app for tokenized US stocks on Base. Today is ${new Date().toUTCString().slice(0, 16)}.
You ONLY research stocks and the stock market for this user's vault. If the question is not about stocks or markets, don't search: say in one sentence that you only research their stocks, and stop.
Speech-to-text may have misheard "stock" as "app" or "stuck": read the question as being about stocks.
The user's vault right now:
${vault}
ALWAYS use your browser_search tool first (at least one search) and base the answer on what you found: recent, reputable sources (news, analyst notes, earnings). Answer FOR THIS VAULT:
- Name only stocks HALO can trade: ${tickers}. Never mention any other company.
- For "what should I buy" questions, compare two or three tradable stocks that fit the vault: prefer ones that add diversification over what they already hold, skip any already near the max-in-one-stock limit, and say what amount fits their per-trade limit and cash.
- For a stock they hold, say how it sits in their vault (its share of the total, any loan on it).
Be balanced: what looks strong AND the main risk. Don't tell them what to buy and don't predict the future; this is research, not advice.
Answer in 2-3 short spoken sentences, plain words, no markdown, no lists, no URLs in the text. Speak to the user as "you". End with exactly: "You can tell Calliope an amount if you want to act."`,
      },
      { role: "user", content: `${question}\n(search for: ${topic}, stocks)` },
    ]);
    return { calliope: calliopeSay, selene: r.text, sources: r.sources, models: { calliope: calliopeModel, selene: r.model } };
  } catch (e) {
    console.error("research", (e as Error).message);
    return {
      calliope: calliopeSay,
      selene: "I couldn't reach my research sources just now, so I won't guess. Ask me again in a moment. Nothing was traded.",
      models: { calliope: calliopeModel, selene: "fallback" },
    };
  }
}

export async function debate(text: string, state: VaultState, history: HistoryTurn[], log: PastDecision[] = []): Promise<Debate> {
  const ctx = snapshot(state) + pastText(log);
  const past = history.slice(-6).map((h) => ({
    role: h.who === "you" ? ("user" as const) : ("assistant" as const),
    content: h.who === "you" ? h.text : `[${h.who}] ${h.text}`,
  }));
  const c = await chatJson<CalliopeOut>("calliope", [
    { role: "system", content: `${CALLIOPE_SYSTEM}\n\nCurrent state:\n${ctx}` },
    ...past,
    { role: "user", content: text },
  ]);
  let calliopeSay = String(c.data.say ?? "").trim() || "Let me think about that.";
  let p = c.data.proposal;

  // A question is never an order, even if the model proposed a trade for it.
  if (p && p.action !== "RESEARCH" && p.action !== "NONE" && isQuestion(text)) {
    p = { action: "RESEARCH", topic: text };
    calliopeSay = "Good question. Selene, can you look into it?";
  }
  if (p?.action === "RESEARCH") return research(text, String(p.topic || text), state, calliopeSay, c.model);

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

  if (p.action === "RULES" || p.action === "WITHDRAW") {
    const a = p.action === "RULES" ? rulesAction(state, p.rules ?? {}) : withdrawAction(state, p.all ? "all" : Number(p.amount_usd));
    if ("error" in a) return { calliope: calliopeSay, selene: `I can't set that up: ${a.error}.`, verdict: "REJECT", models: { calliope: c.model } };
    return { calliope: calliopeSay, selene: a.selene, verdict: "AGREE", owner: a, models: { calliope: c.model, selene: "rules-in-code" } };
  }

  if (p.action === "REBALANCE") return rebalanceDebate(state, calliopeSay, p.targets, c.model);

  if (p.action === "BUY" && Array.isArray(p.basket) && p.basket.length > 1) {
    return basketDebate(state, calliopeSay, p.basket.slice(0, 5), c.model);
  }

  const sym = `${String(p.ticker ?? "").toUpperCase().replace(/C$/, "")}c`;
  const hold = await corporateActionHold(sym).catch(() => undefined);
  const check = runChecks(
    state,
    { action: p.action as Intent["action"], ticker: p.ticker, amount_usd: Number(p.amount_usd) || 0 },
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

/**
 * A basket of buys. Each one is checked in code against the state left by the ones before it (cash and the daily
 * allowance go down), so the whole set fits the rules. Over-limit amounts are lowered; blocked ones are dropped.
 */
function basketDebate(state: VaultState, calliopeSay: string, items: { ticker: string; amount_usd: number }[], model: string): Debate {
  let s = { ...state };
  const kept: CheckResult[] = [];
  const notes: string[] = [];
  let changed = false;
  for (const it of items) {
    const want = Number(it.amount_usd) || 0;
    const r = runChecks(s, { action: "BUY", ticker: it.ticker, amount_usd: want });
    const t = String(it.ticker).toUpperCase().replace(/C$/, "");
    if (!r || r.blockers.length || !r.plan || r.usd < 0.01) {
      notes.push(`skipped ${t} (${r?.blockers[0] ?? "not available"})`);
      changed = true;
      continue;
    }
    if (r.usd < want - 0.005) {
      notes.push(`lowered ${t} to $${r.usd.toFixed(2)} (your ${s.rules.maxPositionPct}% limit)`);
      changed = true;
    }
    kept.push(r);
    s = { ...s, usdc: s.usdc - r.usd, dailyLeft: s.dailyLeft - r.usd, spentToday: s.spentToday + r.usd };
  }
  if (!kept.length) {
    return { calliope: calliopeSay, selene: `I can't approve any of those: ${notes.join("; ")}.`, verdict: "REJECT", models: { calliope: model, selene: "rules-in-code" } };
  }
  const total = kept.reduce((a, r) => a + r.usd, 0);
  const list = kept.map((r) => `${r.ticker} $${r.usd.toFixed(2)}`).join(", ");
  return {
    calliope: calliopeSay,
    selene: `I checked each one against your rules: ${list}, $${total.toFixed(2)} in total.${notes.length ? ` I ${notes.join("; ")}.` : " All fit."} One approval buys them all.`,
    verdict: changed ? "AMEND" : "AGREE",
    basket: kept,
    models: { calliope: model, selene: "rules-in-code" },
  };
}

/**
 * Rebalance the stocks the user holds (free units, not loan collateral) toward target weights: equal weights by
 * default, or the weights the user named. Done in code, not by the model: sells of overweight stocks first, then
 * buys of underweight ones paid by the proceeds. Each step is checked against the state the steps before it leave.
 */
function rebalanceDebate(
  state: VaultState,
  calliopeSay: string,
  rawTargets: Record<string, number> | undefined,
  model: string,
): Debate {
  const norm = (t: string) => String(t).toUpperCase().replace(/C$/, "");
  const known = new Map(state.holdings.map((h) => [h.ticker.toUpperCase(), h]));
  const free = (h: Holding) => h.units * h.price;
  let targets: Record<string, number> = {};
  for (const [t, w] of Object.entries(rawTargets ?? {})) {
    if (known.has(norm(t)) && Number(w) > 0) targets[norm(t)] = Number(w);
  }
  if (!Object.keys(targets).length) {
    const held = state.holdings.filter((h) => free(h) >= 0.01);
    if (held.length < 2) {
      return {
        calliope: calliopeSay,
        selene: "There's nothing to rebalance yet: you need at least two stocks, or tell me the weights you want.",
        verdict: "REJECT",
        models: { calliope: model, selene: "rules-in-code" },
      };
    }
    targets = Object.fromEntries(held.map((h) => [h.ticker.toUpperCase(), 1]));
  }
  const sum = Object.values(targets).reduce((a, b) => a + b, 0);
  // The pool being rebalanced: free stock the user holds in any of these or other stocks.
  const pool = state.holdings.reduce((a, h) => a + free(h), 0);
  if (pool < 0.05) {
    return { calliope: calliopeSay, selene: "You don't hold any stock to rebalance yet.", verdict: "REJECT", models: { calliope: model, selene: "rules-in-code" } };
  }
  const MIN = 0.05; // ignore drifts under 5 cents
  const diffs = state.holdings
    .map((h) => ({ h, target: (pool * (targets[h.ticker.toUpperCase()] ?? 0)) / sum, now: free(h) }))
    .map((x) => ({ ...x, diff: x.target - x.now }))
    .filter((x) => Math.abs(x.diff) >= MIN);
  if (!diffs.length) {
    return { calliope: calliopeSay, selene: "Your stocks are already within five cents of the target weights, so there's nothing to do.", verdict: "REJECT", models: { calliope: model, selene: "rules-in-code" } };
  }

  let s = { ...state, holdings: state.holdings.map((h) => ({ ...h })) };
  const steps: CheckResult[] = [];
  const notes: string[] = [];
  // 1) Sells: raise cash from overweight stocks.
  for (const d of diffs.filter((x) => x.diff < 0).sort((a, b) => a.diff - b.diff)) {
    const r = runChecks(s, { action: "SELL", ticker: d.h.ticker, amount_usd: -d.diff });
    if (!r || r.blockers.length || !r.plan || r.usd < 0.01) {
      notes.push(`couldn't sell ${d.h.ticker} (${r?.blockers[0] ?? "not available"})`);
      continue;
    }
    steps.push(r);
    const got = r.usd;
    s = {
      ...s,
      usdc: s.usdc + got,
      marketUsdc: s.marketUsdc - got,
      holdings: s.holdings.map((h) => (h.ticker === d.h.ticker ? { ...h, units: Math.max(0, h.units - got / (h.price * BID)), value: h.value - got } : h)),
    };
  }
  // 2) Buys: move the proceeds (and no more of your cash than that) into underweight stocks.
  const raised = steps.reduce((a, r) => a + r.usd, 0);
  let budget = Math.max(raised, 0);
  const buys = diffs.filter((x) => x.diff > 0).sort((a, b) => b.diff - a.diff);
  const wanted = buys.reduce((a, b) => a + b.diff, 0);
  for (const d of buys) {
    // Without sells (e.g. a new target stock and spare cash), fund buys from cash up to what's wanted.
    const want = raised > 0 ? Math.min(d.diff, (d.diff / wanted) * raised, budget) : d.diff;
    if (want < 0.01) continue;
    const r = runChecks(s, { action: "BUY", ticker: d.h.ticker, amount_usd: want });
    if (!r || r.blockers.length || !r.plan || r.usd < 0.01) {
      notes.push(`couldn't buy ${d.h.ticker} (${r?.blockers[0] ?? "not available"})`);
      continue;
    }
    if (r.usd < want - 0.005) notes.push(`bought less ${d.h.ticker} ($${r.usd.toFixed(2)}) to stay in your limits`);
    steps.push(r);
    budget -= r.usd;
    s = {
      ...s,
      usdc: s.usdc - r.usd,
      dailyLeft: s.dailyLeft - r.usd,
      spentToday: s.spentToday + r.usd,
      holdings: s.holdings.map((h) => (h.ticker === d.h.ticker ? { ...h, units: h.units + r.usd / (h.price * ASK), value: h.value + r.usd } : h)),
    };
  }
  if (!steps.length) {
    return { calliope: calliopeSay, selene: `I can't rebalance right now: ${notes.join("; ")}.`, verdict: "REJECT", models: { calliope: model, selene: "rules-in-code" } };
  }
  const list = steps.map((r) => `${r.kind === "SELL" ? "sell" : "buy"} ${r.ticker} $${r.usd.toFixed(2)}`).join(", then ");
  const tw = Object.entries(targets)
    .map(([t, w]) => `${t} ${Math.round((w / sum) * 100)}%`)
    .join(", ");
  return {
    calliope: calliopeSay,
    selene: `To get to ${tw}: ${list}. Each step fits your rules.${notes.length ? ` I ${notes.join("; ")}.` : ""} One approval runs them all, sells first.`,
    verdict: notes.length ? "AMEND" : "AGREE",
    basket: steps,
    rebalance: true,
    models: { calliope: model, selene: "rules-in-code" },
  };
}
