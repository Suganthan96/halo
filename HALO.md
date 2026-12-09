# 🎧 Halo
### Two AI agents in your ear that grow, borrow against and protect your stocks, with rules they can never break

**Base "Stocks Maxxing Season" · Track: Agentic Stock Finance · Base Sepolia · PWA (phone + laptop) · Deadline Dec 12, 2026, 23:59 UTC**

---

## 1. Introduction

Halo is a voice-first app for **tokenized stocks on Base**. You say **"Hey Calliope"** and talk about your money the way you would with a friend who knows finance.

Two AI agents work for you:
- 🟣 **Calliope** comes up with ideas and, once you approve, **executes** them.
- 🔵 **Selene** checks every idea: your rules, the news, the risk. She then **proposes the final plan** to you, with the reason and the numbers.

You approve with a **tap on your earbuds**, a **button on screen** or **your voice**. Then a smart contract on Base checks your rules one last time. Your rules and the agents' identities live in **ENS**, so anyone can see who the agents are and what they are allowed to do.

Halo builds a portfolio, rebalances it, lets you **borrow cash against your stocks without selling**, repays that loan from money the agent earns, and **speaks up first** when a stock drops, a loan gets risky or the market opens or closes.

---

## 2. The problem

1. **Investing still needs screens and expertise.** Tokenized stocks trade 24/7 on Base, but you still need charts, apps and time to understand what is happening.
2. **AI trading assistants ask for blind trust.** Voice and AI trading tools exist (Robinhood Cortex, Webull voice orders, Public Alpha), but they are **US-only**, mostly **screen-based**, **off-chain**, and you simply have to trust that the AI does the right thing.
3. **One AI can be confidently wrong.** A single agent that proposes and executes has nobody checking its work.
4. **Stock-backed loans are risky and silent.** You can borrow against stocks in DeFi, but nobody watches the loan for you, warns you before liquidation, or explains what happened afterwards.
5. **Agents have no verifiable identity or history.** When software trades your money, you usually can't check *which* agent it is, *what* it may do, *who* can stop it, or *why* it made a decision last week.
6. **Most people outside the US are left out** of modern AI-assisted investing.

---

## 3. The solution

| Problem | How Halo solves it |
|---|---|
| Screens and expertise | **Voice-first** on phone and laptop; agents explain in plain words with real-money numbers |
| Blind trust in AI | **Two agents that check each other**, plus **your approval**, plus **a contract that enforces your rules** |
| One AI can be wrong | Calliope proposes, **Selene challenges** and proposes the final plan; they negotiate before you hear anything |
| Silent, risky loans | **Borrow by voice**, **auto-repay** from agent earnings, **automatic voice alerts** before and after liquidation, overnight-gap stress tests |
| No agent identity or history | **ENS names** for every agent and user; rules and guardrails stored as **ENS records** that the contract reads; **every decision recorded on-chain as ENS subnames** (who proposed, what Selene decided and why, what you approved, what happened) |
| US-only products | Built for **non-US users**, on tokenized stocks issued under Reg S |

### The core loop
```
🗣️ You: "Hey Calliope, …"   (or an event: price drop, loan risk, market open/close)
  → 🟣 Calliope proposes an idea
  → 🔵 Selene checks it (rules, news, risk) and negotiates (max 2 rounds)
  → 🔵 Selene PROPOSES THE FINAL PLAN to you: decision + reason + numbers
  → 👤 You APPROVE (tap / button / spoken code; Face ID if big) or reject
       → your browser signs the plan with your approval key (your proof)
  → 🔵 Selene signs the approved plan
  → 🟣 Calliope EXECUTES it
  → ⛓️ The vault reads your rules from ENS and checks everything again
  → 🎧 "Done" (or "Blocked: max 15% per company")
  → 🧾 Recorded on-chain as ENS subnames: d42.alice.halo.eth
       ├─ calliope.d42…  (proposal)   ├─ selene.d42…  (verdict + why)
       ├─ you.d42…       (approval)   └─ tx.d42…      (result)
```

---

## 4. Why we are building this

- **Tokenized stocks are new.** Coinbase-issued stocks on Base (about 236 with supply) make shares programmable, 24/7 and global. This is the moment to design how ordinary people should use them.
- **Agents are coming to finance.** The question is no longer *whether* AI will manage money, but **how to make it safe**. We want to show that safe agents need checks: a second agent, the human, and code.
- **Voice is the most natural interface**, and earbuds make it private and hands-free.
- **The hackathon asks for exactly this.** Base's Agentic track asks for research-to-portfolio agents (2.2), stock-backed credit for agents (2.3) and agents that earn (2.1). Halo covers all three in one product.

## 5. Purpose

> **Make investing in stocks as easy as talking, and as safe as code.**

- **Accessible:** anyone outside the US, on any phone or laptop, by voice.
- **Accountable:** every decision is explained, every agent is named, every rule is public, and **every decision is permanently recorded on-chain** as ENS subnames.
- **Safe by design:** an agent can't act alone, can't act without you, and can't break your rules, even if it is hacked.
- **Calm:** the agents watch the market and your loan so you don't have to, and tell you before something goes wrong.

---

## 6. How you use it

### Devices and controls
| Device | Talk | Approve / reject |
|---|---|---|
| 📱 Phone | "Hey Calliope…" | On-screen ✅/❌, or voice ("confirm 47") |
| 💻 Laptop | "Hey Calliope…" | On-screen ✅/❌, or voice |
| 🎧 Earbuds | "Hey Calliope…" | **Double tap = approve, triple tap = reject**, or voice; single tap = stop/repeat/acknowledge |

- "Hey Calliope" is the only wake word; Selene always speaks right after Calliope, in a different voice.
- A plain "yes" never approves: you say a random **spoken code**. Big actions always need **Face ID / passkey**.
- PWA limit: the agents speak automatically while the app is open in listening mode (screen kept awake). In the background you get push notifications.

### End-to-end journey
1. **Install** the PWA; confirm you are not a US person.
2. **Sign in with a passkey** (Base Account), get test USDC. *Optional:* verify with **Base Verify** to unlock full borrowing.
3. **Meet the agents:** "Hey Calliope" → 🟣 "Hi, I'm Calliope…" → 🔵 "And I'm Selene…"
4. **Say your rules** → written to your ENS name `alice.halo.eth` with Face ID.
5. **Build a portfolio:** "Invest my $500 in AI" → Selene removes unavailable or rule-breaking picks → you approve → bought.
6. **Daily life:** small trades, questions ("why did Tesla drop?"), morning briefing, market open/close announcements.
7. **Borrow without selling:** "I need $100 for rent, don't sell my stocks" → Selene checks loan level, interest and overnight risk → approve → USDC in your wallet.
8. **Earn and repay:** another app pays $0.50 (x402) for Calliope's daily brief → part of it repays your loan automatically.
9. **Price drop:** agents speak first, explain *why* (market-wide, temporary or serious) with sources, give options in real money.
10. **Loan danger:** warnings at 45% and 60%, reserve repayments, opt-in small sales; a **liquidation alert** the moment Morpho liquidates (77% LTV line), read from Morpho's own `Liquidate` events.
11. **Guardrail demo:** Selene refuses a rule-breaking trade; a "hacked" Calliope trade without Selene's signature is **reverted by the contract**; pausing Calliope's ENS name locks her out everywhere.
12. **Decision history:** every decision is on-chain as `dN.alice.halo.eth` with `calliope` / `selene` / `you` / `tx` subnames. Ask "Hey Calliope, why did we buy Nvidia last week?" and she reads the record back.
13. **Withdraw** any time with Face ID.

---

## 7. The two agents

| | 🟣 Calliope | 🔵 Selene |
|---|---|---|
| **Role** | First idea, then **executes** the approved plan | Checks, negotiates, **proposes the final plan** |
| **Personality** | Fast, action-first | Careful, cites sources |
| **AI** | **Groq API** (low latency for voice) | **OpenRouter API** (strong reasoning model) |
| **On-chain** | Sends the transaction | Signs the approved plan (EIP-712) |
| **ENS** | `calliope.halo.eth` | `selene.halo.eth` |

### Selene's checklist
1. Does the plan match what you asked?
2. Hard rules (checked by code, not AI): allowed stock, max % per company, per-trade and daily limits, loan limit, stock not paused.
3. Fresh price and market open (repaying is always allowed).
4. *Why*: news + market comparison, with sources (never guesses).
5. Risk after the plan: loan level after a −10% / −20% overnight drop, cash left.
6. Cost vs benefit.
7. Is there a gentler option (use cash before selling, smaller size, hold)?

Verdicts: **agree** → final plan to you · **counter** → Calliope revises · **reject** → reason + safe alternative · **ask you** → a question · **deadlock** → you hear both sides and choose.

**The AI decides, code enforces:** Selene's key signs only if her verdict is "agree", the code rule check passes, **and you approved** (your approval key signed the plan). The vault requires all three signatures: Calliope's, Selene's and yours. If Selene is unavailable, nothing executes (except loan repayments and an opted-in stop-loss, which the contract checks itself).

---

## 8. ENS: identity, rules and guardrails

ENS is Halo's **single source of truth** for who the agents are, what they may do, and what your rules are.

### Where it is stored
A contract on Base can't read ENS records on Ethereum directly, so the records live in **`HaloNames`, our ENS-compatible registry on Base Sepolia** (namehash, `text`, `addr`, ENS events). The vault reads them in the same transaction. Linking `halo.eth` on Sepolia so names also work in normal ENS apps is a stretch goal; `halo.base.eth` (Basenames) is the mainnet plan.

### Agent records (`calliope.halo.eth`, `selene.halo.eth`)
| Record | Example | Enforced by |
|---|---|---|
| `addr` | the agent's key | Vault: only this key is accepted |
| `xyz.halo.role` | `proposer` / `reviewer` | Vault |
| `xyz.halo.status` | `active` / `paused` | Vault: **kill switch** for every vault |
| `xyz.halo.actions` | `TRADE,BORROW,REPAY,PROTECT_SELL,STOP_LOSS` | Vault |
| `xyz.halo.maxTradeUsd` | `250` | Vault: cap on top of user limits |
| `agent-context` (ENSIP-26) | role, AI provider, tools, "never" list | Loaded into the agent's instructions; public |
| `agent-endpoint[web]` (ENSIP-26) | the paid brief URL | Other agents |
| `description`, `avatar`, `url` | profile | App, anyone |

### User records (`alice.halo.eth`, owned by your passkey)
`addr` = your vault · `xyz.halo.approvalKey` (your browser's approval key, registered with Face ID) · trusted agents · allowed and banned stocks · max % per company · per-trade and daily limits · stop-loss · max loan % · repay share · protective-sale setting · alert levels · max price age · plain-English summary.

### Guardrails
| Situation | Action | Effect |
|---|---|---|
| Lower a limit | Voice + Face ID | Instant |
| Raise a limit | Voice + Face ID | After **24 hours** |
| Agent misbehaves | Status → `paused` | Blocked in **every** vault |
| Agent key leaked | Point the name to a new key | All vaults follow |
| Stop trusting an agent | Remove from your list | Locked out of your vault |

- Only the Halo admin key writes agent records; a guardian key can only **pause**. Only your passkey writes your records. **Agents can never write any record.**
- Rules and decision records on ENS are public; balances and loans are not stored there.

---

### Every decision recorded on-chain as ENS subnames 🧾

Every decision gets its **own subname under your name**, and each step of the decision gets a **sub-subname** under that. Together they form a public, permanent, step-by-step record of who proposed what, what Selene decided and why, what you approved, and what the contract did.

```
alice.halo.eth                         ← you
└─ d42.alice.halo.eth                  ← decision #42 (summary + status)
   ├─ calliope.d42.alice.halo.eth      ← Calliope's proposal
   ├─ selene.d42.alice.halo.eth        ← Selene's verdict + final plan + why
   ├─ you.d42.alice.halo.eth           ← your approval or rejection
   └─ tx.d42.alice.halo.eth            ← what the contract did
```

**Records (example: "Hey Calliope, buy $50 of Nvidia")**
| Name | Records |
|---|---|
| `d42.alice.halo.eth` | `xyz.halo.type` = TRADE · `status` = executed · `summary` = "Bought $20 of NVDAc" · `trigger` = "voice: buy $50 of Nvidia" · `time` · `contenthash` = hash of the full debate transcript |
| `calliope.d42…` | `addr` = Calliope's key · `proposal` = "Buy $50 NVDAc" · `reason` = "Fell 6% today, cheaper" |
| `selene.d42…` | `addr` = Selene's key · `verdict` = counter → agree · `rounds` = 1 · `final` = "Buy $20 NVDAc" · `reasons` = "$50 → 18%, limit 15%" · `sources` · `risk` = "loan 38% → 38%; −20% gap → 47%" |
| `you.d42…` | `decision` = approved · `method` = double tap · `signature` = your approval-key signature of the plan |
| `tx.d42…` | `txhash` · `block` · `result` = executed · (if blocked) `blockedRule` = maxWeightBps |

**What gets a decision record**
| Event | Recorded as |
|---|---|
| Plan you approved → executed | `status = executed` |
| Plan you approved → contract blocked it | `status = blocked` + `blockedRule` |
| Plan you rejected | `status = rejected-by-you` (no `tx`) |
| Selene rejected Calliope's idea | `status = rejected-by-selene` (no `you`, no `tx`) |
| Automatic action (stop-loss, loan repayment, protective sale) | `status = automatic` + the rule that triggered it |
| Liquidation by the pool | `status = liquidated` + amount sold + penalty |
| Rule change | `r7.alice.halo.eth`: old value, new value, effective time |

**Who writes it (agents still can't edit anything)**
- Records are written **by the HaloVault contract itself**, in the same transaction as the action. HaloNames gives each vault one narrow permission: **create new decision subnames under its own user's name**.
- The log is **append-only**: a decision subname can be created once and **never changed or deleted**, not even by the admin.
- Rejections (no on-chain action) are logged through `vault.logDecision(...)`, which needs Selene's signature (for her rejection) or your approval-key signature (for yours).
- Agents still **can't change rules or rewrite history**; they can only submit a decision that the vault checks and records.

**Proving that you approved**
- At setup, your browser creates an **approval key** (registered with Face ID in your ENS record `xyz.halo.approvalKey`).
- A tap, button or spoken code makes the browser **sign the plan** with that key. Big actions use your passkey instead.
- The vault requires **three signatures**: Calliope (sender), Selene (reviewer) and **you** (approval key or passkey). The `you.d42…` record stores your signature, so anyone can verify you said yes.

**Cost and privacy**
- Short values on-chain; the full debate transcript is stored off-chain (IPFS or the app), and its **hash** goes in `contenthash`, so it can't be altered unnoticed.
- Decision records are **public**: amounts and stocks are visible. A "private log" option (hashes only) is future work.

**In the app:** a **Decision history** screen lists `d1…dN` by resolving the subnames, and each card links to the names and the transaction. 🗣️ "Hey Calliope, why did we buy Nvidia last week?" → she reads `d42`'s records back to you.

---

## 9. What we are using

### Base
| Component | Use |
|---|---|
| **Base Sepolia** (84532) | All contracts and transactions |
| **Coinbase Tokenized Stocks API** (`api.coinbase.com/v1/tokenized-stocks`) | Real stock list, metadata, NAV prices, pause flags, corporate actions |
| **B20 token model** | ERC-8056 multiplier, pending multiplier (`effectiveAt`), paused features, corporate actions, prospectuses — read from the real mainnet tokens and API |
| **Chainlink NAV feeds** (mirrored) | Testnet price feed copying the real price **and** its real update time; never act on frozen prices |
| **Base Verify** (onchain, Base Sepolia) | One credit line per real person (verified X account), via SignerRegistry `0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02` |
| **Builder Codes (ERC-8021)** | Attribution suffix on every Halo transaction |
| **Base Account** (Coinbase Smart Wallet) | Passkey sign-in, Face ID approvals |
| **CDP Paymaster** | Gas-free transactions for users |
| **x402** | Calliope's pay-per-request stock brief (agent earnings) |

### ENS
| Component | Use |
|---|---|
| **HaloNames** (ENS-compatible, Base Sepolia) | Agent identity, agent guardrails, user rules |
| **ENSIP-5 / ENSIP-11** | Text and address records |
| **ENSIP-19** (reverse registrar `0x00000BeEF055f7934784D6d81b6BC86665630dbA`) | Primary names on Base Sepolia ("calliope.halo.eth" instead of `0x…`) |
| **ENSIP-26** (draft) | `agent-context`, `agent-endpoint` records |
| **Decision subnames** | `dN.alice.halo.eth` + `calliope` / `selene` / `you` / `tx` sub-subnames: the on-chain audit trail; `contenthash` = hash of the full debate transcript |
| **Sepolia ENS** `halo.eth` | L1 parent name (stretch: link via L2 resolver) |

### AI and voice
| Component | Use |
|---|---|
| **Groq API** | Calliope |
| **OpenRouter API** | Selene, with web search for sources |
| **Picovoice Porcupine Web** | On-device "Hey Calliope" wake word |
| **Web Speech API** | Speech-to-text |
| **speechSynthesis** | Two agent voices |
| **Media Session API** | Earbud taps |
| **Wake Lock API, Web Push** | Listening mode, background alerts |

### App and infrastructure
Next.js (TypeScript) PWA · wagmi + viem · Foundry (Solidity) · Neon Postgres · Vercel (HTTPS, deploy) · external cron for the price/loan watcher.

### Smart contracts (Base Sepolia)
| Contract | Job |
|---|---|
| **HaloNames** | ENS-compatible registry: identity, agent guardrails, user rules (24-hour delay on raising limits), **append-only decision log as subnames** |
| **HaloVault** (one per user) | Holds your money; executes only plans sent by Calliope, signed by Selene **and approved by you** (your signature), checked against ENS rules; records every decision as ENS subnames |
| **StockMarket** | Buy/sell at the live NAV price ± 0.30%, paid in **real Circle USDC**; refuses stale or zero prices |
| **Testnet stock tokens + NavMirrorFeed** | Coinbase stocks exist only on Base mainnet (chain 8453), so each testnet token records its real mainnet token and mirrors its real Chainlink NAV + timestamp. The feed doubles as the Morpho oracle |
| **Morpho Blue (real)** | Borrow/repay/liquidation on the real Morpho Blue on Base Sepolia: USDC markets for all 236 listed stocks, AdaptiveCurve IRM, LLTV 77%. The first 13 via `script/AddLoanMarkets.s.sol`; the other 223 via `StockLister` (`script/AddStocks.s.sol`, chunked) |
| **Prices for all 236 stocks** | Coinbase publishes a Chainlink NAV feed for 13 tokens; for the other 223 it publishes none (no `nav_price` in its API either). Those use the live exchange price (Nasdaq/NYSE quote, via Yahoo Finance chart data) × the token's Coinbase multiplier, which is the same formula as the NAV, stamped with the real trade time. `MirrorBatch` pushes them in one tx per 50 feeds (`web/scripts/mirror-prices.mjs`) |
| **HaloVerify (Base Verify)** | BaseVerifyConsumer: provider `x`, `followers gte 0` (any real linked X account, no paid blue check); one X account per borrower; gasless relayed claim |

---

## 10. Market hours and alerts

US market: **Mon–Fri 9:30 AM – 4:00 PM New York** = **8:00 PM – 2:30 AM IST** (winter; one hour earlier from Mar 14, 2027). Closed weekends and US holidays (Dec 25, Jan 1); early close Dec 24 at 1:00 PM ET.

| When | Agents say (automatically) |
|---|---|
| 15 min before open | Loan level + gap-down check |
| At open | How your stocks opened |
| 30 min before close | Overnight stress test, suggest a repayment if needed |
| At close | Day summary; borrowing and stop-loss paused |
| Loan 45% / 60% | Warning / urgent alert with a fix |
| Liquidation | What was sold, the penalty, what you have left, why it happened |

Liquidation alerts can't be muted. Urgent alerts repeat every 2 minutes until you acknowledge them.

---

## 11. Security

- Keys for Groq, OpenRouter, Picovoice, CDP, the agents and the admin live **only in server environment variables**, never in the app, the code repository or chat.
- Agents hold **no user funds**. An action needs **Calliope + Selene's signature + your signature + the contract's rule check**, and is then recorded permanently as ENS subnames.
- News and web text reach the agents as data only; nothing an agent says can raise a limit.
- Signatures carry a nonce and a 2-minute deadline (no replays).
- No selling, borrowing or liquidation on frozen prices.

---

## 12. Build plan

| Day | Build | Build-in-public post |
|---|---|---|
| **Dec 9** | PWA, "Hey Calliope" wake word, voice in/out, earbud taps, buttons, spoken code, stock data, Calliope (Groq) + Selene (OpenRouter) loop | "Hey Calliope" clip |
| **Dec 10** | Contracts (HaloNames, Vault, StockMarket, testnet stock tokens, NAV mirror feeds, Morpho markets, HaloVerify) + tests, deploy, passkey wallet, paymaster, Builder Codes, first on-chain trades | "Selene can veto Calliope on-chain" |
| **Dec 11** | Price drops, stop-loss, borrowing, loan protection, liquidation alerts, market clock, push, ENS records + kill switch + **decision log subnames + history screen**, Base Verify, x402 earn → repay, demo mode, guardrail demo | Sneak peek |
| **Dec 12** | Morning briefing, polish, record the 3-minute Loom, post on X tagging @buildonbase, submit the form (target 18:00 UTC; hard deadline 23:59 UTC) | Final demo |

**If behind, cut in this order:** x402 earning → Base Verify → per-user ENS names → morning briefing → push notifications.

### Demo video (3 minutes)
1. Walking with earbuds: "I just bought 6 AI stocks without touching my phone."
2. The problem.
3. "Invest $500 in AI": Calliope proposes, Selene corrects, double tap, done.
4. A trade on the laptop with an on-screen button.
5. Borrow $100 without selling.
6. x402 payment repays part of the loan.
7. Market open + price shock → agents speak first → loan protected → then a liquidation alert.
8. Guardrails: Selene refuses; hacked-Calliope trade reverts; pausing `calliope.halo.eth` blocks her everywhere.
9. Decision history: open `d42.alice.halo.eth` and its `calliope` / `selene` / `you` / `tx` subnames, the full audit trail on-chain.
10. ENS records on screen. *"Two agents in your ear. Borrow without selling. Rules they can never break."*

---

### Design
Blue and white, dot-matrix headings, a dotted "halo" ring that reacts to voice. Full frontend plan: [FRONTEND.md](FRONTEND.md).

## 13. Risks

| Risk | Fallback |
|---|---|
| Earbuds stop sending taps when the mic is open | Phone/laptop mic for voice; earbuds for audio and taps |
| Wake word service limits | openWakeWord, or a push-to-talk button |
| Browser without speech recognition (e.g. Firefox) | Ask the user to use Chrome, Edge or Safari |
| L1 link for `halo.eth` | Names resolve inside Halo and on the explorer |
| Base Verify contract source not public | Call the SignerRegistry directly |
| x402 support for test USDC | Cut x402 earning |
| AI tool-calling quality | Swap models by configuration |

---

## 14. Beyond the hackathon

- Move to **Base mainnet** with real Coinbase tokenized stocks (swap addresses) and **`halo.base.eth`** Basenames.
- Link names to Ethereum ENS so any ENS app can verify agents.
- More agent roles (a tax helper, a dividend planner), each with its own ENS identity and guardrails.
- Native apps for listening with the screen locked.
- A **private decision log** (only hashes on-chain, details readable by you).

*Testnet build on Base Sepolia. Real: Circle USDC, Morpho Blue, Base Verify, live Coinbase NAV prices. Testnet-only: the stock tokens (Coinbase's exist only on Base mainnet). Coinbase tokenized stocks are only available to persons in eligible jurisdictions outside of the U.S. Not financial advice.*


---

## Agent identity (ERC-8004)

Calliope and Selene are registered in the official ERC-8004 IdentityRegistry on Base Sepolia, each from its own wallet, so each agent owns its identity NFT. Their `registration-v1` files are stored on chain as `data:` URIs and list the agents' ENS names (`calliope.halo.eth`, `selene.halo.eth`); those names carry `agent-registration[…]` and `erc8004` text records pointing back. Script: `web/scripts/register-agents.mjs`.

## x402 revenue → auto-repay

`GET /api/x402/brief?vault=0x…` sells Calliope's live stock brief (Chainlink NAVs of Coinbase tokenized stocks) for $0.01 USDC over x402 v2 (`exact` scheme, Base Sepolia, x402.org facilitator). The `payTo` is per user: `HaloRevenue.boxOf(vault)`, a deterministic CREATE2 RevenueBox that can receive money before it exists. After settlement the server calls `sweep`. The box repays the vault's largest Morpho loan on its behalf and sends the remainder to the vault as cash. Anyone may sweep, because the USDC can only go to the vault or to paying down its own debt. `GET /api/x402/revenue?vault=` lists past sweeps. Buyer agent: `web/scripts/x402-buy.mjs`.

## Deployed on Base Sepolia (chain 84532)

| Contract | Address |
|---|---|
| HaloNames (ENS-compatible names, rules, decision log) | `0xff05A240Cc6ECeDdd9ba4D5A2110726A2bF1AF96` |
| HaloVaultFactory | `0x837FA01800a75cA0435b30761355cb259022fe7b` |
| HaloVault implementation | `0xaa5953527F2dc7eCe723f15909323Bb5C6B242Be` |
| StockMarket | `0x3bD3794B120Dbe1cbf85d2C870b84DefFC618f14` |
| HaloVerify (Base Verify consumer) | `0xD684ad8E765aD7894812d5BAf04Ff1dBF2bdA08E` |
| **Circle USDC (real)** | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
| **Morpho Blue (real)** | `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb` |
| **AdaptiveCurve IRM (real)** | `0x46415998764C29aB2a25CbeA6254146D50D22687` |
| **Base Verify SignerRegistry (real)** | `0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02` |
| Calliope (sends plans) | `0x98C13Eb0CE39ADDf1342C1227A7c096eA544ca72` |
| Selene (signs plans) | `0x3fF7310Ec9971e96dD2Ff0995d97C056216558AE` |
| HaloRevenue (x402 revenue → Morpho repay) | `0xBB185FAB9759363785E107A9ee1BcD9Fb885C116` |
| **ERC-8004 IdentityRegistry (official)** | `0x8004A818BFB912233c491871b3d84c89A494BD9e`: Calliope = agent #11165, Selene = agent #11166 |

| Stock | Testnet token | NAV mirror feed | Morpho market |
|---|---|---|---|
| AAPL | `0x9523703D19cD704562477be51bdf0aE6f9A9Ad4b` | `0x503ae4E02E2b26B68551142cbF6cAFfee63Dfb6c` | ✅ `0xd8964851…` |
| AMZN | `0xc34D51bcc976f845A8E0Bb72232b2D1d9FA40798` | `0xf861A1C91bEb5eC3D04d4505c01E385CDb30E83c` | ✅ `0xa7a1fb10…` |
| ANT | `0xd4B7936cee3E79344a12293d16F84eFEB1BE960d` | `0xf42E871bd05D5ae885222708897fD4D6b0C310c1` | ✅ `0xafca977f…` |
| CRCL | `0x15EAD7feF232152590F9943B6deF44c0Db71f942` | `0x3028b6E596D08705e6Bdc27815A30D90987Cb06F` | ✅ `0x3656beba…` |
| GOOGL | `0xb32bDb240c79e7953Acc9f4d148C669D00542207` | `0xCcf4be2e380cF82eb027b2DD3d97Ed7c5619d112` | ✅ `0xfcf1bc45…` |
| INTC | `0x9b2135EdD924daa29066A910ce40182261F2B04E` | `0xc544644cd47205F82844877da6EA9Af3BA393A38` | ✅ `0x4e61b3ed…` |
| META | `0xE29c6D17CAe1c958F3f7cFbaD61795811A9f3347` | `0x9d3a887bB6aD01b57ed05aA946C0E8af60ec9501` | ✅ `0x9670464b…` |
| MSFT | `0x9f629C7020059Ed8f637BfFF9a54f486b3EDA0BD` | `0x48568d5f1a531b5C49f86da34767130724136414` | ✅ `0x4881db37…` |
| MSTR | `0x21725f4222248CBCb2c7D8ecE76c309e5982efc9` | `0xEc2ac5a01854F28A7E79b6a33104378915EE5208` | ✅ `0x04ac98a2…` |
| NVDA | `0xd7094883491626Dc36cD4908bF1FD65396796852` | `0x9e8FA084c02f38D5959d2582573050Db22b8aa71` | ✅ `0xef082f61…` |
| SNDK | `0xd1BA8224634Fa39306d77095f62503450c8C1937` | `0x18232F8A4088A5F0e1F703d40C22991fD897C661` | ✅ `0x45acc8c7…` |
| SPCX | `0x59D28309FF85B1FcAcD9632d244d88a94494c337` | `0xdaa88156B5e0805A0AaF19EEed75106698efED5B` | ✅ `0x62b80cf0…` |
| TSLA | `0xd386511a7a72374dA73a6E9A8E7fd59f5b01b8B7` | `0x2De58490401A96989bb18707464EE11b035b029A` | ✅ `0x18da66dd…` |

**Verified live:** `demo7612.halo.eth` → "buy fifty cents of nvidia" → Selene amended to $0.45 (15% cap) → approved → `d1.demo7612.halo.eth`; then "buy twenty cents of apple" → `d2.demo7612.halo.eth`, both with `calliope.` / `selene.` / `you.` / `tx.` records on chain.
