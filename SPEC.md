# 🎧 Halo: two AI agents in your ear that grow, borrow against and protect your stocks

> Say **"Hey Calliope"**. Calliope proposes what to do with your money. **Selene** answers right after: she checks it, argues if needed, and decides what is right and why. You approve with a tap, a button or your voice, and a smart contract on Base makes sure neither agent can ever break your rules.

| | |
|---|---|
| **Event** | Base "Stocks Maxxing Season". Deadline **Dec 12, 2026, 23:59 UTC** (Dec 13, 05:29 IST). Submit a Loom demo posted on X tagging @buildonbase + the Google form |
| **Track** | **Agentic Stock Finance**. Covers ideas **2.2** (research → portfolio), **2.3** (stock-backed credit: borrow, repay from revenue, react to price drops) and **2.1** (an agent that earns USDC via x402). Also touches 3.1 (index) and 3.3 (stock-backed loans, overnight-gap stress test) |
| **Network** | **Base Sepolia** (testnet). Real stock list and real prices come from Coinbase's live API; stock tokens are testnet tokens keyed to the real mainnet tokens (Coinbase's exist only on chain 8453); USDC, Morpho Blue and Base Verify are the real deployments. The rules say testnet entries are not judged less favourably |
| **Platform** | **PWA only**, on phone and laptop. Earbuds optional |
| **AI** | Calliope → **Groq API**. Selene → **OpenRouter API** |
| **Identity** | **ENS** names for both agents and every user vault, with agent text records (ENSIP-26) |
| **Users** | People outside the US (tokenized stocks are Reg S; US-user trading makes a project ineligible) |

---

## 1. The problem and why Halo is new

- Tokenized stocks on Base trade 24/7, but using them still means screens, charts and trusting software with your money.
- Voice trading exists (Robinhood Cortex, Webull voice orders), but it is **US-only, screen-first, off-chain**, and you simply have to trust the AI.
- Stock-backed loans exist in DeFi, but nobody **watches** the loan for you, warns you before liquidation or explains what happened.

**What no one else does:**
1. **Two agents that debate every money move out loud**: one proposes, one challenges. You hear both sides in 10 seconds.
2. **Voice-first on any device**, with earbud taps for hands-free approval.
3. **Borrow without selling**, by voice, auto-repaid from money the agent earns.
4. **On-chain guardrails**: a trade needs Calliope's submission **and** Selene's signature **and** must pass your rules in the contract. One hacked agent can't move money.
5. **Verifiable agents**: each agent has an ENS name whose records say who it is, which vault it serves and which rules bind it.

---

## 2. How you talk to it

**One PWA on phone and laptop. Earbuds are optional and add taps.**

| Device | Talk | Hear | Approve / reject |
|---|---|---|---|
| 📱 **Phone** | "Hey Calliope…" | Phone speaker | ✅ / ❌ **buttons on screen**, or **voice** (spoken code) |
| 💻 **Laptop** | "Hey Calliope…" | Laptop speakers | ✅ / ❌ **buttons on screen**, or **voice** (spoken code) |
| 🎧 **Earbuds** (phone or laptop) | "Hey Calliope…" | In your ear, private | **Double tap = approve, triple tap = reject**, or **voice**; screen buttons still work. **Single tap** = stop speaking / repeat / acknowledge an alert |

- **"Hey Calliope" is the only wake word.** You never call Selene; she always speaks right after Calliope.
- **Spoken code:** a plain "yes" never approves anything. The agent asks for a random number: "To buy $30 of Nvidia, say *confirm 47*."
- **Big actions** (over your per-trade or daily limit, withdrawals, changing rules) always need **Face ID / passkey**, in every mode.
- **Wake word on the device:** Picovoice Porcupine Web with a custom "Hey Calliope" keyword (fallback: openWakeWord in the browser). Audio is sent for speech-to-text only **after** the wake word.
- **Two voices:** Calliope and Selene use two different text-to-speech voices so you always know who is talking.
- **On speakers:** the mic pauses while an agent talks, and echo cancellation is on.
- **Listening mode:** the screen stays awake (Wake Lock API) and dims to a dark view. A PWA can't listen or speak with the screen locked; then alerts arrive as **push notifications** and are spoken when you open the app.
- ⚠️ **Earbud call-mode risk:** opening a Bluetooth earbud mic can switch earbuds into call mode (HFP), and taps may stop arriving. Mitigation: the **phone/laptop mic** hears the wake word; earbuds are for audio and taps. Test with `earbud-test/index.html` on Day 1.

---

## 3. The two agents

| | 🟣 **Calliope**, the proposer | 🔵 **Selene**, the negotiator |
|---|---|---|
| **Job** | Finds ideas, proposes **what** to do | Checks it, finds **what is right, what is needed and why**, then agrees, counters or rejects |
| **Personality** | Fast, upbeat, action-first | Careful, cites sources, asks "what could go wrong?" |
| **AI provider** | **Groq API** (very low latency, good for voice) | **OpenRouter API** (a strong reasoning model) |
| **Tools** | `list_stocks`, `get_prices`, `get_portfolio`, `get_loan`, `market_clock`, `propose_plan` | `web_search`, `check_rules`, `stress_test`, `get_prices`, `get_portfolio`, `get_loan`, `market_clock`, `agree` / `counter` / `reject` |
| **Final say** | Makes the first proposal, then **executes** the plan you approved | **Proposes the final plan** to you, then co-signs it once you approve |
| **On-chain key** | `proposer`: sends the transaction | `reviewer`: signs the plan (EIP-712) after your approval |
| **ENS name** | `calliope.halo.eth` | `selene.halo.eth` |

### The loop (every money move and every alert)
```
Trigger: your voice ("Hey Calliope, …")  OR  an event
         (price drop, loan risk, liquidation, market open/close,
          money received, portfolio drift, morning briefing)
  → 🟣 Calliope PROPOSES  (buy / sell / rebalance / borrow / repay / hold)
  → 🔵 Selene CHECKS      (your rules, news, risk, overnight-gap stress test)
        ├─ agree   → final plan
        ├─ counter → Calliope revises (max 2 rounds)
        └─ reject  → explains why
     still disagree after 2 rounds → you hear both sides in one line each, you pick
  → 🔵 Selene PROPOSES THE FINAL PLAN to you (decision + reason + numbers)
  → 👤 You APPROVE or reject (tap / button / spoken code; Face ID if big)
        reject → nothing happens
  → 🔵 Selene's key signs the approved plan (code re-checks the rules first)
  → 🟣 Calliope EXECUTES it: sends the transaction with Selene's signature
  → ⛓️ HaloVault re-checks every rule on-chain → executes or reverts
  → 🎧 Calliope: "Done" + link (or "Blocked by your vault" + reason)
  → 🧾 The vault records the decision as ENS subnames: d42.alice.halo.eth
       + calliope. / selene. / you. / tx. sub-subnames (Section 9.6)
```

**Simple questions** get a short Selene line ("Correct, and it's closed on Friday for Christmas"), so the conversation stays fast.

### Selene's decision step (what happens when "Selene checks and decides")

**Rule 1: the AI decides, code enforces.** Selene's model gives a verdict, but her signing key is used **only by server code**, and only if the verdict is `agree` **and** the deterministic rule check passes. Her model never touches a key.

**Her checklist, in order (stops at the first hard failure):**
| # | Check | How | If it fails |
|---|---|---|---|
| 1 | **Matches what you asked?** | Compare the plan with your words ("don't sell" but the plan sells → mismatch) | Reject |
| 2 | **Hard rules** | `check_rules` (code, not AI): allowed stock, ≤ max % per company, ≤ per-trade and daily limit, loan ≤ max, stock not paused | Counter with the biggest amount that fits, or reject |
| 3 | **Fresh price / market open** | Feed `updatedAt` ≤ `maxPriceAge`; market clock | Wait ("I'll do it when the market opens"). Repay is always allowed |
| 4 | **Why** (for sells and drops) | `web_search` + compare with the whole market → market-wide / temporary / serious | No source found → says "reason unknown", never guesses |
| 5 | **Risk after the plan** | `stress_test`: loan level and portfolio after a −10% and −20% overnight drop; cash reserve left | Worst-case loan > 60% or reserve < 5% → counter smaller |
| 6 | **Cost** | Fees + interest vs the benefit | Not worth it (e.g. a $2 rebalance with a $1 fee) → reject, "not needed" |
| 7 | **Less harmful option?** | Repay from cash before selling; smaller size; hold | Counter with the gentler option |

**Her output** (structured JSON, also shown as a card):
```json
{
  "verdict": "agree | counter | reject | ask_user",
  "final_plan": { "kind": "TRADE", "sell": "USDC", "buy": "NVDAc", "usd": 20 },
  "reasons": ["$50 would make Nvidia 18%, your limit is 15%"],
  "sources": ["https://…"],
  "risk": { "loan_now": 0.38, "loan_after": 0.38, "loan_if_minus_20": 0.47 },
  "needs_face_id": false,
  "spoken": "The drop is market-wide, but $50 breaks your 15% limit. $20 keeps you at 15%. Double-tap to buy $20."
}
```
Every spoken verdict gives **the decision + one reason + the numbers**, in two sentences at most.

**What happens next, per verdict:**
| Verdict | Next step | What you do |
|---|---|---|
| ✅ **agree** | 🎧 Selene proposes the final plan to you | **Approve** (tap / button / "confirm 47"; Face ID if big) or reject. On approve: code re-runs `check_rules` → Selene's key signs (EIP-712, nonce, 2-min deadline) → **Calliope executes** → the vault checks again → 🎧 Calliope: "Done" + link |
| 🔁 **counter** | Calliope accepts or argues once more (max 2 rounds) → becomes agree or reject | Nothing until a final plan is read out |
| ❌ **reject** | No signature, nothing can execute → 🎧 reason + a safe alternative ("hold" or a smaller amount) | Accept the alternative, or drop it. You can still act yourself with **Face ID** (owner action), but the contract's rules still apply |
| ❓ **ask_user** | Selene needs info ("Tesla only, or all car stocks?") | Answer by voice; the loop restarts |
| ⚖️ **still disagree after 2 rounds** | 🎧 one line from each agent | **You pick**. Selene signs your pick only if it passes the hard rules |

**Fail-safe:** if Selene's model times out (> 8 s) or errors, the default is **no signature, nothing executes**: 🎧 "Selene is unavailable, so I haven't done anything." Only contract-verified automatic actions still run without her: `REPAY` and an opted-in `STOP_LOSS` (the contract itself checks the trigger price).

### Example
> 🗣️ "Hey Calliope, buy $50 of Nvidia."
> 🟣 **Calliope:** "Nvidia fell 6% today. Buying $50 while it's cheaper."
> 🔵 **Selene:** "The drop is market-wide, so the reason to own Nvidia still holds. But $50 would push Nvidia to 18%, over your 15% limit. $20 keeps you at 15%. Double-tap to buy $20."

### Who does what, by task
| Task | 🟣 Calliope | 🔵 Selene |
|---|---|---|
| Build the portfolio | Picks stocks and weights from your brief | Checks sources, rules, availability; drops weak picks |
| Buy / sell | Proposes the trade and size | Checks weight limit, daily limit, the news |
| Rebalance | Spots drift, proposes trades | Checks whether it's needed and what it costs |
| Borrow | Proposes an amount when you need cash | Checks loan level, interest, overnight-gap risk |
| Repay | Proposes repaying when money arrives | Confirms the split (loan / reserve / stocks) |
| Price drop | Proposes hold / sell / buy more | Finds **why** (market-wide, temporary, serious) and decides |
| Loan danger / liquidation | Proposes repay or a small sale | Picks the least harmful fix, explains it first |
| Market open / close | Reads the briefing | Runs the overnight stress test |

**Automatic actions** (stop-loss, the repay share of incoming money, opted-in loan protection) follow rules you set and the contract enforces. Selene still announces each one and explains why.

---

## 4. What the agents do with your stocks

1. **Find:** filter the live list of Coinbase tokenized stocks (about 236 with supply) by your rules.
2. **Research:** news and fundamentals with sources, labelled FACT / ASSUMPTION / OPINION.
3. **Buy:** USDC → stock tokens, only after your approval. Tokens stay in **your** vault.
4. **Rebalance:** fix drift beyond your per-company cap.
5. **Borrow:** lend you USDC against your stocks instead of selling them, within your loan limit.
6. **Earn:** Calliope sells a daily "stock brief" to other apps and agents via **x402** (pay-per-request USDC).
7. **Repay:** every USDC that arrives (agent earnings, your deposits) pays down the loan first, by the share you set.
8. **Protect:** on a price drop, explain why and offer choices; keep the loan away from liquidation.
9. **Report:** morning briefing, market open/close, answers to questions, alerts.

**Never:** withdraw your money, break your rules, trade without approval (except opted-in automatic rules), act on frozen prices, predict ("it will go back up"), or hide losses.

---

## 5. End-to-end flow

### Stage 1: Install and check
1. Open the PWA → "Add to Home Screen" (phone) or "Install" (laptop Chrome/Edge).
2. Eligibility: "I am not a US person" checkbox + IP country check on the server. US users are blocked.

### Stage 2: Wallet and identity
3. **Sign in with a passkey**: Base Account (Coinbase Smart Wallet), no seed phrase. Gas is sponsored by the CDP Paymaster on Base Sepolia.
4. Get demo USDC from the in-app faucet (testnet).
5. **Optional, unlocks full borrowing:** prove you're a real person with **Base Verify** (verified X account) → one credit line per human (Section 8.2).
6. Your vault gets an ENS name, e.g. `alice.halo.eth`.

### Stage 3: Meet the agents
7. Tap **Start** → wake-word listener on, screen kept awake, earbuds detected if connected.
8. Say "Hey Calliope" → 🟣 "Hi, I'm Calliope. I find ideas and propose moves." → 🔵 "And I'm Selene. I check every idea before it touches your money."
9. Quick check: "Double-tap to approve, triple-tap to reject" (earbuds), or "say *confirm 12*" (voice).

### Stage 4: Your rules (once)
10. Say your rules: sectors you like, exclusions, max % per company, per-trade and daily limits, drop-alert levels, optional stop-loss, and **loan rules** (max borrow as % of stock value, share of incoming money that repays the loan, whether the agents may sell a small slice to avoid liquidation).
11. Calliope structures them; Selene checks for gaps ("You set no daily limit. I suggest $100.").
12. Face ID → rules written as **ENS text records on your name `alice.halo.eth`** (one transaction). The agents and your vault both read them from there.
13. Deposit USDC into the vault. Only you can withdraw.

### Stage 5: Build the portfolio
14. 🗣️ "Hey Calliope, invest my $500 in the future of AI."
15. 🟣 filters stocks → picks a basket + a USDC reserve. 🔵 researches with sources, checks rules and availability ("TSMC isn't available as a tokenized stock"), dry-runs `check_rules`.
16. 🎧 Spoken plan; 📱 pie chart, reasons, sources.
17. Above your limit → Face ID → executed → 🎧 "Done. You own 6 AI companies." + explorer link.

### Stage 6: Daily life
- **6A Small trade:** "Hey Calliope, add $30 to Nvidia" → 🔵 OK → tap / button / "confirm 31".
- **6B Morning briefing:** P&L, movers, drift → rebalance proposal → approve.
- **6C Questions:** "Hey Calliope, why did Tesla drop?" → 🟣 short answer → 🔵 adds context and source.
- **6D Price drop:** Section 6.
- **6E Borrow without selling:** "Hey Calliope, I need $100 for rent, don't sell my stocks." → 🟣 proposes $100 → 🔵 "Your loan would be 20% of your stock value (limit 30%). Interest 5% a year, about 40 cents a month. Safe even if stocks drop 25% overnight." → approve → USDC to your wallet.
- **6F Earn and repay:** another app pays $0.50 via x402 for Calliope's brief → 🔵 "We earned 50 cents. 25 cents went to your loan. You owe $74.75." (automatic, no tap)

### Stage 7: Guardrail demo
- "Hey Calliope, put $200 more into Nvidia" → would be 41% → 🔵 **Selene refuses** and offers $20.
- Force it from the server without Selene's signature (simulating a hacked Calliope) → **the contract reverts** → red banner + explorer link.
- Three layers: Selene refuses → the contract needs her signature → the contract checks your rules.

### Withdraw
- Only you, with Face ID, any time. Withdrawing stocks that back a loan is blocked if it would push the loan over your limit.

---

## 6. Price drops

### Step 1: Watch (levels set in Stage 4)
| Drop | Action |
|---|---|
| −3% in a day | Nothing; mentioned in the briefing |
| −7% in a day | 🔔 Alert + why |
| −20% from your purchase price | 🔔 Alert + a decision |

### Step 2: Find out why (Selene)
| Why | Meaning | Suggestion |
|---|---|---|
| 🌍 Whole market fell | Not a company problem | Hold |
| 📉 Temporary bad news | Company still fine | Hold, or buy a little more |
| 🚨 Serious problem (fraud, CEO exit, lost business) | The reason to own it may be gone | Sell some or all |

### Step 3: Tell you, you decide
> 🟣 "Heads up: Tesla dropped 9% today." 🔵 "The reason is weak sales in China (Reuters). The market is down only 1%, so this is Tesla-specific. You're down $12 on Tesla, 2% of your total. Options: hold, sell half, or buy $20 more."

- Pick by voice ("Hey Calliope, sell half") → restated → approve. "Hold" needs no approval.
- Losses are always given **in money and as % of the whole portfolio**.

### Step 4: Optional stop-loss
"If any stock falls 25% below what I paid, sell it automatically." Stored on-chain; only that rule can sell without you; Selene announces it after.

### Step 5: Protect the loan (if you've borrowed)
**Loan level = loan ÷ value of your stocks.**

| Loan level | Action |
|---|---|
| < 30% | ✅ Normal repayments |
| 30–45% | 🟡 Warning; 100% of incoming money goes to the loan |
| 45–60% | 🟠 Repay from your USDC reserve; offer "add $X or sell a small slice" |
| > 60% | 🔴 If you opted in: sell the **smallest slice** needed to get back to 40%. Otherwise urgent alert |
| 77% | ⛔ Morpho Blue liquidates (LLTV 77%, liquidation incentive per Morpho). The agents' job is to never get here |

### Market closed 🌙
Tokenized stocks trade 24/7, but the **Chainlink NAV feeds update 24/5 and hold their last value on nights, weekends, holidays and during corporate actions**. Base's docs: never settle or liquidate against a frozen feed.
- No selling, borrowing or liquidation on stale prices; stop-loss pauses. **Repaying always works.**

---

## 7. Automatic voice alerts and market clock 🔔

The agents **speak first, without a wake word**: Calliope announces, Selene explains and suggests. Urgent alerts play a chime, interrupt anything else and **repeat every 2 minutes until you single-tap / press OK**.

### Liquidation alerts (can't be muted)
| Event | 🎧 What you hear |
|---|---|
| Loan reaches 45% | 🟣 "Your loan is at 46%." 🔵 "Liquidation is at 77%. I can repay $20 from your reserve. Approve?" |
| Loan reaches 60% | 🚨 🟣 "Urgent: loan at 62%." 🔵 "If stocks fall 17% more, the pool sells them at a 10% penalty. Approve selling $35 of Tesla to get back to 40%." |
| **Liquidation happened** | 🚨 🟣 "Liquidation: the pool sold $140 of your Tesla to repay your loan, with a $14 penalty." 🔵 "Your loan is now $0. You still have $310 in stocks and $25 in USDC. It happened because Tesla opened 22% below last night's close, faster than we could react." |
| Agents protected you | 🔵 "Tesla fell, so I sold $35 to keep your loan safe. It's back to 40%. Nothing was liquidated." |

Liquidations are detected from Morpho Blue's `Liquidate(id, caller, borrower, …)` event filtered by the vault, so the alert fires even if someone outside Halo triggered it.

### Market clock ⏰
US market (NYSE / Nasdaq), Mon–Fri, **9:30 AM – 4:00 PM New York time**:

| | New York | UTC | India (IST) |
|---|---|---|---|
| Opens | 9:30 AM | 14:30 | **8:00 PM** |
| Closes | 4:00 PM | 21:00 | **2:30 AM** (next day) |

- Winter times (Nov 1, 2026 – Mar 13, 2027). From Mar 14, 2027: 7:00 PM – 1:30 AM IST.
- Closed weekends and US holidays (e.g. Dec 25, Jan 1). Early close **Dec 24, 2026, 1:00 PM ET** (11:30 PM IST).
- Computed with the `America/New_York` time zone + a holiday list, and cross-checked with the feed's `updatedAt`.

| When | 🎧 Announcement |
|---|---|
| 15 min before open | "Market opens in 15 minutes. Your loan is at 38%; a 10% gap down would take it to 42%, still safe." |
| At open | "Market is open. Tesla opened −4%, Nvidia +1%. Portfolio −$6. Loan 40%." |
| 30 min before close | "Closes in 30 minutes; prices freeze overnight. A 15% overnight drop would take your loan to 52%. Repay $20 now?" |
| At close | "Closed until 8 PM tomorrow India time. Today +$4. Stop-loss and borrowing paused." |

Market updates can be muted ("Hey Calliope, no market updates"); liquidation alerts can't.

---

## 8. How Halo uses Base

### 8.1 Tokenized stocks (docs: tokenized-stocks overview + list-tokenized-stocks)
- **Data source:** `https://api.coinbase.com/v1/tokenized-stocks` (public, no key, read-only).
  - `GET /?page_size=500&include_zero_supply=false` → `contract_address`, `symbol` (e.g. `TSLAc`), `name`, `description`, `decimals`, `icon_url`, `total_supply`, `isin`, `multiplier`, `paused_features`, `nav_price`, `nav_price_updated_at`, `first_mint_date`.
  - `/nav-feeds` (Chainlink feed per token), `/metadata/{ticker}`, `/images/{symbol}`, `/corporate-actions`.
- **Rules we follow from the docs:**
  - Identify tokens by **address**, not symbol.
  - Show holdings with `balanceOfUI` (raw × multiplier); store and settle in **raw** units.
  - Price = share price × multiplier (total-return). A **zero or missing `nav_price` is not a price**.
  - Respect `paused_features` (0 transfer, 1 mint, 2 burn, 3 seize): a paused stock is shown as "unavailable".
  - Check `updatedAt` / `nav_price_updated_at` against `maxPriceAge` before any trade, borrow or liquidation.
  - Corporate actions: a pending multiplier change (`effectiveAt() > now`) is announced to the user.
- **Testnet:** tokenized stocks are mainnet only (chain 8453). On Base Sepolia we deploy **testnet stock tokens** (8 decimals, each storing its real mainnet token address), and a **NAV mirror feed** (Chainlink-style `latestRoundData`, 8 decimals) that copies the real `nav_price` **and its real `updatedAt`**, so frozen-market behaviour is real, not faked. Moving to mainnet = swapping addresses.

### 8.2 Base Verify: "assign user attributes" (docs: assign-user-attributes)
- **Verify Users Onchain** runs on **Base Sepolia only**, no API key. SignerRegistry: `0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02`.
- **Use in Halo:** **HaloVerify** implements `BaseVerifyConsumer` (`REGISTRY`, `provider()` = `x`, `conditions()` = `followers gte 0` (any linked X account; one per person), `cutoffBlock()`). Borrowing needs a one-time claim:
  1. User signs a SIWE message (statement exactly *"Claim eligibility for a Base Verify onchain benefit."*, `chainId 84532`, resource `eip155:84532:<HaloVerify>`).
  2. App `POST https://verify.base.dev/v1/onchain_verifications` with `{ message, signature }` → `{ identityHash, expiration, signature }`.
  3. HALO relays `HaloVerify.claimFor(user, identityHash, expiration, signature)` (the signature is bound to the user) → stores `identityHash`; the vault checks `isVerified(owner)` before every BORROW.
  - Result: **one credit line per real person** (sybil-resistant), and no personal data on-chain.
  - Without verification, borrowing still works with a lower limit (10%), labelled "unverified".
- **Not available:** Base Verify has **no country trait**, so the non-US check stays as self-declaration + IP country.
- ⚠️ The docs don't name the package for `BaseVerifyConsumer.sol`: find it on Day 2 (Base GitHub). If not found, call `SignerRegistry.verifyVerification(user, identityHash, expiration, signature)` directly.

### 8.3 Builder Codes (ERC-8021) (docs: assign-user-attributes)
- Register Halo on **dashboard.base.org** → Settings → Builder Code.
- Append the attribution suffix to **every** Halo transaction (user and agents):
  ```ts
  import { Attribution } from "ox/erc8021";
  const DATA_SUFFIX = Attribution.toDataSuffix({ codes: [process.env.NEXT_PUBLIC_BUILDER_CODE!] });
  // agent keys: viem createWalletClient({ chain: baseSepolia, transport: http(), dataSuffix: DATA_SUFFIX })
  // user wallet: pass dataSuffix on each wagmi writeContract, or as the sendCalls dataSuffix capability
  ```
- Works on Base Sepolia (check the input data on sepolia.basescan.org). Needs viem ≥ 2.45.

### 8.4 Wallet, gas, payments
- **Base Account / Coinbase Smart Wallet** with passkeys (wagmi + viem), on Base Sepolia.
- **CDP Paymaster** sponsors user gas on Base Sepolia (Coinbase Developer Platform, listed in Base's Builder Stack).
- **x402** for Calliope's paid brief (6F). Verify on Day 3 that the token we use works with x402 on Base Sepolia; **6F is the first feature cut if time runs out.**
- **Builder Stack** (docs: builder-stack) is a partner discount directory, not a technical stack. Useful: CDP (RPC, paymaster), Alchemy/QuickNode credits, CoinGecko API. Not required.

---

## 9. How Halo uses ENS: identity + rules + guardrails in one place

**Idea:** ENS is not just a label. It is the **single source of truth** for who each agent is, what it may do, and what your rules are. The agents **read** their guardrails from ENS, the **contract enforces** the same records, and **anyone can verify** them.

### 9.1 Where the names live
A contract on Base can't read ENS records stored on Ethereum (Sepolia) directly. So the records live **on Base Sepolia**, in our own **ENS-compatible registry** (`HaloNames`), where the vault can read them in the same transaction.

| Layer | What | Why |
|---|---|---|
| **HaloNames** (Base Sepolia) | ENS-style registry + resolver: namehash nodes, `text(node, key)`, `addr(node, coinType)`, owner per name, `TextChanged` / `AddrChanged` events | The vault and the agents read identity and rules here, on-chain, same chain |
| **`halo.eth`** (Sepolia ENS) | Parent name, linked to HaloNames via an L2 resolver (Durin-style, CCIP-Read) | So `calliope.halo.eth` also resolves in normal ENS apps and tools. **Stretch goal**; if it doesn't work in time, names resolve inside Halo and on the explorer only |
| **Primary names (ENSIP-19)** | Agent keys set reverse names on Base Sepolia (`0x00000BeEF055f7934784D6d81b6BC86665630dbA`) | The app and history show "calliope.halo.eth" instead of `0x…` |
| **Mainnet plan** | `halo.base.eth` (Basenames) | Basenames aren't documented on Base Sepolia |

### 9.2 The names and their records

**🟣 `calliope.halo.eth`: agent identity + agent guardrails**
| Key | Example | Used by |
|---|---|---|
| `addr` (Base Sepolia) | Calliope's key | **Vault**: only this address may execute |
| `description`, `avatar`, `url` | "Halo proposer agent…" | App, anyone |
| `agent-context` (ENSIP-26) | Role, AI provider (Groq), tools, what it may never do | Anyone; Calliope's own system prompt loads it |
| `agent-endpoint[web]` (ENSIP-26) | `https://<app>/api/brief/calliope` | Other agents (x402 paid brief) |
| `xyz.halo.role` | `proposer` | **Vault** |
| `xyz.halo.status` | `active` / `paused` | **Vault**: `paused` = this agent can't do anything (kill switch) |
| `xyz.halo.actions` | `TRADE,BORROW,REPAY,PROTECT_SELL,STOP_LOSS` | **Vault**: anything else is refused |
| `xyz.halo.maxTradeUsd` | `250` | **Vault**: global cap per action, on top of each user's rules |

**🔵 `selene.halo.eth`**: the same keys, with `role = reviewer`. Her `addr` is the key whose signature the vault demands.

**👤 `alice.halo.eth`: your vault + your rules (owned by your passkey wallet)**
| Key | Example | Meaning |
|---|---|---|
| `addr` (Base Sepolia) | Alice's HaloVault | Where her money is |
| `xyz.halo.agents` | `calliope.halo.eth,selene.halo.eth` | Which agents she trusts. Remove one = it's locked out of her vault |
| `xyz.halo.approvalKey` | `0xA11c…` | Her browser's approval key (set with Face ID). Signs every plan she approves |
| `xyz.halo.allow` | `NVDAc,MSFTc,GOOGLc,AMDc,AVGOc` | Stocks the agents may trade |
| `xyz.halo.deny` | `MOc,PMc` | Never (e.g. tobacco) |
| `xyz.halo.maxWeightBps` | `1500` | Max 15% per company |
| `xyz.halo.maxTradeUsd` | `100` | Per action without Face ID |
| `xyz.halo.dailyLimitUsd` | `100` | Per day without Face ID |
| `xyz.halo.stopLossBps` | `2500` | Auto-sell at −25% (0 = off) |
| `xyz.halo.maxLtvBps` | `3000` | Borrow up to 30% of stock value |
| `xyz.halo.repayShareBps` | `5000` | 50% of incoming money repays the loan |
| `xyz.halo.protect` | `on,4500,4000` | Opt-in protective sale: trigger 45%, target 40% |
| `xyz.halo.alerts` | `700,2000` | Alert at −7% a day and −20% from cost |
| `xyz.halo.maxPriceAge` | `90000` | Seconds before a price counts as stale |
| `xyz.halo.rules` | "max 15%/company · $100/day · stop-loss 25% · max loan 30%" | Plain-English summary for people |

### 9.3 How each part uses the records
```
You say your rules  →  Calliope structures them  →  Selene checks for gaps
   →  Face ID  →  ONE transaction writes the text records on alice.halo.eth
   →  TextChanged events  →  app + agents reload

Every plan:
   Calliope & Selene READ alice.halo.eth rules + their own guardrail records
   (rules go into their prompts as data, and into check_rules as numbers)
   →  you approve  →  Selene signs  →  Calliope executes
   →  HaloVault READS THE SAME RECORDS on-chain and enforces them:
        • caller == addr(calliope.halo.eth), role proposer, status active
        • signature from addr(selene.halo.eth), role reviewer, status active
        • both agents listed in alice's xyz.halo.agents
        • action allowed for the agent, ≤ agent cap and ≤ alice's limits
        • stock allowed, weight, daily limit, loan level, fresh price
   →  any failure → revert with the rule's name ("Blocked: maxWeightBps")
```
- **One source of truth:** the agents and the contract can't disagree about the rules, because both read the same records.
- For cheap on-chain reads, HaloNames stores the numbers as typed values and serves them as ENS text strings to everyone else (one storage, two views).

### 9.4 Guardrails this gives you
| Situation | What you (or the admin) do | Effect |
|---|---|---|
| Change a rule | "Hey Calliope, lower my daily limit to $50" → Face ID | Text record updated → enforced immediately |
| **Raise** a limit | Same, Face ID | Takes effect after **24 hours** (a stolen session can't instantly unlock big trades); lowering is instant |
| Agent misbehaves | Set `xyz.halo.status = paused` on `calliope.halo.eth` | **Every vault** refuses Calliope at once (global kill switch) |
| Agent key leaked | Update `addr` on `selene.halo.eth` to a new key | Every vault follows the new key; the old one is useless |
| You stop trusting an agent | Remove it from your `xyz.halo.agents` | Locked out of **your** vault only |
| Anyone wants to verify | Look up the names | Sees each agent's role, status, caps, and your public rule summary |

### 9.5 Who can write what
- **Agent names** (`calliope`, `selene`): only the Halo admin key. Status `paused` can also be set by a separate "guardian" key, which can only pause, never unpause or change limits.
- **User names** (`alice`): only the owner's passkey wallet. Agents can **never** write any record.
- **Decision subnames** (`d42.alice…`): created only by the user's own vault, once, append-only (Section 9.6).
- Privacy note: rules on ENS are **public**. Stock lists and limits are visible to anyone, but balances and loans are not stored there.

### 9.6 Every decision recorded on-chain as ENS subnames 🧾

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

### 9.7 Reading in the app
- Inside Halo: direct viem `readContract` calls to HaloNames (`text`, `addr`, `rules`). Through normal ENS (`getEnsAddress` / `getEnsText` / `getEnsName`): only once the Sepolia `halo.eth` link works. The app shows a **"Rules on ENS ✅ in sync"** badge with a link to the records.

⚠️ ENS is not a Stocks Maxxing prize partner; it adds trust and polish, not a separate prize. ENSIP-26 agent keys are a draft standard. ENSIP-25 (ERC-8004 agent registry) is out of scope: no Base Sepolia registry is documented.

---

## 10. Architecture

```
PHONE / LAPTOP (PWA, Next.js)
  🗣️ "Hey Calliope" wake word (Porcupine Web, on-device)
  🎙 speech-to-text (Web Speech API)   🔊 two TTS voices (speechSynthesis)
  🎧 taps via Media Session API        🖱 ✅/❌ buttons   🔢 spoken code
  📊 portfolio, proposal cards, debate transcript, alerts
  🔐 Base Account (passkey) + CDP Paymaster    🪪 ENS names (viem)
  🔔 Web Push (when the app is in the background)
          │ HTTPS
SERVER (Next.js route handlers on Vercel)
  /api/talk          voice turn → Calliope (Groq) ⇄ Selene (OpenRouter) → plan
  /api/execute       approved plan → Calliope key sends, Selene signature attached
  /api/tick          price watcher, loan watcher, market clock, briefing
                     (every 30 s from the open app + every minute from an external cron)
  /api/alerts        Morpho Liquidate events + LTV warnings → spoken alerts
  /api/brief/[agent] x402-paid stock brief (6F)
  /api/stocks        cached Coinbase tokenized-stocks list + NAV
  /api/demo/*        demo controls (price shock, freeze feed, buyer-bot payment)
  DB: Postgres (Neon) — users, rules mirror, cost basis, alerts, push subscriptions
          │
BASE SEPOLIA (84532)
  HaloVaultFactory → HaloVault (one per user)
  StockMarket (buy/sell testnet stock tokens at NAV ± 0.30% for real USDC)
  Testnet stock tokens (TSLAc, NVDAc, …) + NavMirrorFeed per stock (also the Morpho oracle)
  Morpho Blue (real) USDC markets + HaloVerify (BaseVerifyConsumer) + Circle USDC (real)
  Base Verify SignerRegistry 0x4f15…1a02 (deployed by Base)
  HaloNames: ENS-compatible registry/resolver — agent identity, agent guardrails,
                user rules (read by the vault on-chain)
SEPOLIA (ENS)  halo.eth → linked to HaloNames via L2 resolver (stretch)
```

**Stack:** Next.js (App Router) + TypeScript · wagmi + viem · Foundry (contracts) · OpenAI-compatible clients for Groq and OpenRouter · Porcupine Web · web-push · Neon Postgres · Vercel (HTTPS is required for the mic, PWA install and push).

---

## 11. Smart contracts (Base Sepolia)

### HaloVault (one per user, via a factory)
- Roles: `owner` (user's smart wallet) and its ENS node (`alice.halo.eth`). Agents are **not** stored in the vault: it resolves `calliope.halo.eth` / `selene.halo.eth` in HaloNames on every call.
- **Rules are read from ENS** (the user's records in HaloNames, Section 9.2): allow/deny, `maxWeightBps`, `maxTradeUsd`, `dailyLimitUsd`, `stopLossBps`, `maxPriceAge`, `maxLtvBps`, `repayShareBps`, protect settings. The vault keeps no separate copy.
- **Three-signature rule:** besides the two agents, every plan needs **your** signature, from your approval key (`xyz.halo.approvalKey` on your ENS name) or your passkey for big actions.
- After each action (or rejection via `logDecision`), the vault calls `HaloNames.createDecision(...)` to record it (Section 9.6).
- **Two-agent rule:** `execute(Plan plan, bytes seleneSig)` requires `msg.sender == addr(calliope.halo.eth)` **and** `seleneSig` = an EIP-712 signature by `addr(selene.halo.eth)` over `(plan, nonce, deadline)`, both with `status = active`, the right `role`, listed in the user's `xyz.halo.agents`, and the action in their `xyz.halo.actions`.
- Plan kinds and checks:
  - `TRADE(tokenIn, tokenOut, amount)`: allowed token, weight ≤ `maxWeightBps`, value ≤ `maxTradeUsd`, daily volume ≤ `dailyLimitUsd`, fresh price, not paused.
  - `BORROW(amount, to)`: LTV after ≤ `maxLtvBps`, fresh price; `to` must be the owner or the vault.
  - `REPAY(amount)`: always allowed.
  - `PROTECT_SELL(token, amount)`: only if LTV > `protectLtvBps`, `protectOptIn` is on, and the sale doesn't take LTV below `targetLtvBps`.
  - `STOP_LOSS(token)`: only if price ≤ cost × (1 − `stopLossBps`) and the price is fresh.
- Owner-only: `withdraw` (blocked if it would break `maxLtvBps`), `executeAsOwner(Plan)` for big actions (passkey). Rules and trusted agents are changed on the user's ENS name, not in the vault.

### HaloNames (ENS-compatible registry + resolver)
- Nodes by ENS namehash; `owner(node)`, `setSubnodeOwner` (admin creates `alice.halo.eth` for each new user, owned by her wallet).
- `text(node, key)` / `setText` (ENSIP-5), `addr(node, coinType)` / `setAddr` (ENSIP-11), events `TextChanged`, `AddrChanged`.
- Typed rule storage: `setRules(node, Rules)` writes all rule keys in one transaction; `rules(node)` returns the struct for the vault; `text()` serves the same values as strings.
- **24-hour delay on raising limits**: `pendingRules` + `effectiveAt`; lowering is instant.
- Guardian key: may only set `xyz.halo.status = paused` on agent names.
- **Decision log:** `createDecision(parentNode, label, records[])` callable only by the vault registered for that user name; creates `dN` and its `calliope` / `selene` / `you` / `tx` sub-subnames with their text records in one call. Existing decision nodes are **immutable** (no `setText`, no re-create). Emits `DecisionRecorded(user, id, status)`.
- `sweepIncome()`: sends `repayShareBps` of new USDC to the loan.
- Events: `Executed`, `Blocked(reason)`, `StopLossTriggered`, `Borrowed`, `Repaid`, `Protected`.

### StockMarket
- `buy(token, usdcIn)` / `sell(token, amountIn)` at the NavMirrorFeed price ± 0.3% fee; mints/burns the testnet stock tokens; pays out real USDC. Reverts on a stale price or a paused token.

### Testnet stock tokens (ERC-20, 8 decimals)
- `uiMultiplier()`, `balanceOfUI()`, `toUIAmount()`, `fromUIAmount()`, `pausedFeatures`; minter = StockMarket.

### NavMirrorFeed
- Chainlink-style `latestRoundData()`, `decimals() = 8`. `push(answer, updatedAt)` by the server, copying the real Coinbase `nav_price` and `nav_price_updated_at`. Demo overrides only from the demo-admin key, labelled in the UI.

### Lending: Morpho Blue (real deployment)
- One isolated Morpho market per loanable stock: loan = Circle USDC, collateral = stock token, oracle = NavMirrorFeed (`price()` = answer × 1e26), IRM = AdaptiveCurve, **LLTV 77%**. The vault supplies collateral, borrows, repays (by shares when clearing), and PROTECT is a flash-deleverage through `onMorphoRepay`. Anyone (e.g. x402 revenue) can `repay` on the vault's behalf.
- `enroll(identityHash, expiration, sig)` → Base Verify check; one `identityHash` per credit line.
- Liquidation is Morpho's own `liquidate`, open to anyone past the LLTV; HALO listens for `Liquidate` events.

### USDC (real)
- Circle USDC on Base Sepolia (`0x036CbD53842c5426634e7929541eC2318f3dCF7e`); users get it from faucet.circle.com. No HALO-issued dollar token.

---

## 12. Security

- API keys (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, Picovoice, CDP), the agent private keys and the demo-admin key live **only** in server env vars (`.env.local`, Vercel env). Never in the client, the repo or chat.
- Agents hold **no user funds**; they can only call `execute` with a co-signed plan, and the vault re-checks every rule.
- Prompt-injection defence: news and web text reach Selene as data only, and nothing an agent says can raise a limit, because limits live in the contract.
- The spoken code stops a bystander's "yes" from approving; passkey for anything big.
- Selene's signature includes a nonce and a deadline (no replays).

---

## 13. Demo mode (clearly labelled "Simulation")
An admin panel for the video:
- **Price shock:** push −9% / −22% to a stock's mirror feed.
- **Freeze feed:** simulate the market being closed.
- **Buyer bot:** pays for Calliope's brief via x402.
- **Hacked-agent button:** sends a plan without Selene's signature → revert.

---

## 14. Demo video (3 min)

| Time | Shows |
|---|---|
| 0:00–0:15 | Walking with earbuds: "I just bought 6 AI stocks without touching my phone." |
| 0:15–0:30 | Problem: voice trading is US-only, screen-first, and you have to trust the AI |
| 0:30–1:05 | Stage 5: "Hey Calliope, invest $500 in AI" → Calliope proposes, Selene corrects ("TSMC isn't available") → double tap → done |
| 1:05–1:20 | 6A on **laptop**: on-screen button / "confirm 31" |
| 1:20–1:40 | 6E: "I need $100 for rent, don't sell" → borrow → Selene's stress test → approve |
| 1:40–1:55 | 6F: buyer bot pays via x402 → "25 cents went to your loan" |
| 1:55–2:20 | Market open + price shock → agents speak first: loan at 48% → reserve repays → 41%. Then a −22% gap → **Liquidated** alert |
| 2:20–2:45 | Stage 7: Selene refuses → hacked-agent button → **contract reverts** |
| 2:45–3:00 | ENS: `calliope.halo.eth` records on screen. Tagline: "Two agents in your ear. Borrow without selling. Rules they can never break." |

---

## 15. Build plan (Dec 9 → Dec 12)

### Day 1: Dec 9 (today): voice shell + agents
- [ ] Next.js PWA: manifest, service worker, install, HTTPS deploy on Vercel
- [ ] Wake word "Hey Calliope" (Porcupine Web), speech-to-text, two TTS voices
- [ ] Earbud taps (from `earbud-test`), on-screen buttons, spoken code
- [ ] **Test earbud call mode** on your phone and laptop
- [ ] `/api/stocks`: Coinbase list + NAV, cached
- [ ] Calliope (Groq) + Selene (OpenRouter) with tools and the propose → check → agree loop (read-only, no chain yet)
- [ ] X post: "Hey Calliope" clip

### Day 2: Dec 10: contracts + wallet
- [ ] Foundry: **HaloNames** (ENS-compatible registry: identity + rules), testnet stock tokens, NavMirrorFeed, StockMarket, HaloVault (+ factory, reads rules and agents from HaloNames), Morpho Blue markets, HaloVerify (Base Verify)
- [ ] Tests: rule reverts, two-agent signature, LTV, liquidation, stale price
- [ ] Deploy to Base Sepolia; NAV mirror job
- [ ] Base Account passkey + CDP Paymaster; Builder Code suffix
- [ ] `/api/execute`: Stage 5 + 6A end to end on-chain
- [ ] X post: "Selene can veto Calliope on-chain" revert clip

### Day 3: Dec 11: money features + ENS
- [ ] 6D price drops, stop-loss, market-closed handling
- [ ] 6E borrow, loan protection, `Liquidated` listener
- [ ] Automatic alerts + market clock + Web Push
- [ ] ENS: agent records (identity, role, status, actions, caps), user rule records written by voice + Face ID, kill-switch demo, **decision log subnames (`dN` + `calliope` / `selene` / `you` / `tx`) + Decision history screen + approval key**, ENSIP-19 primary names, "Rules on ENS ✅" badge. Stretch: link `halo.eth` on Sepolia
- [ ] Base Verify enroll for borrowing
- [ ] 6F x402 brief → repay (cut first if late)
- [ ] Demo mode panel; Stage 7

### Day 4: Dec 12: polish + submit
- [ ] Morning briefing (6B), UI polish, error states
- [ ] Record the Loom (3 min), post on X tagging @buildonbase
- [ ] Submit the form **before 23:59 UTC (05:29 IST, Dec 13)**; aim for 18:00 UTC

### Cut list (in order, if behind)
1. 6F x402 earning → replace with "your deposit repays the loan"
2. Base Verify enroll → borrowing unverified with the lower limit
3. Per-user ENS subnames → only the `calliope` / `selene` names
4. Morning briefing
5. Web Push (alerts only while the app is open)

---

## 16. Risks to check early
| Risk | Check | Fallback |
|---|---|---|
| Earbuds stop sending taps when the mic is open | Day 1 with `earbud-test` | Phone/laptop mic for voice, earbuds for audio + taps |
| Porcupine custom keyword or free tier | Day 1 | openWakeWord, or a "Calliope" button + push-to-talk |
| Web Speech API missing in a browser (e.g. Firefox) | Day 1 | Show "use Chrome, Edge or Safari" |
| ENS subnames on Sepolia (v1 vs v2 tools) | Day 3 | Create the 3 names manually in the ENS app |
| `BaseVerifyConsumer` source not public | Day 2 | Call `SignerRegistry.verifyVerification` directly |
| x402 token support on Base Sepolia | Day 3 | Cut 6F |
| Groq / OpenRouter tool-calling quality | Day 1 | Swap models via config |
| Vercel cron limits | Day 1 | External free cron hitting `/api/tick` + client polling |

---

## 17. What you need to provide
- **Groq API key** (console.groq.com) and **OpenRouter API key** (openrouter.ai), put in `.env.local` yourself. **Never paste keys in chat.**
- **Picovoice AccessKey** (console.picovoice.ai, free) and a custom "Hey Calliope" keyword.
- A **Base Sepolia** wallet with test ETH for deploying. Two fresh keys for Calliope and Selene will be generated by a script straight into `.env.local`.
- **Sepolia ETH** for ENS registration.
- A **Vercel** account (deploy), **Neon** Postgres (via Vercel Marketplace), a **CDP** account (Paymaster), a **dashboard.base.org** project (Builder Code).
- An **X account** with a verified badge, if you want to demo Base Verify.

---

## Sources read
- Base: assign-user-attributes (Builder Codes, Base Verify), tokenized-stocks overview, list-tokenized-stocks + API reference, builder-stack; Base Verify onchain + social pages; Builder Codes app-developer page.
- ENS: subnames, ENSv2 subnames, text records, CCIP-Read, ENSIP-19 (L2 primary names), ENSIP-25/26 (agent records, drafts), deployments; CDP Basenames FAQ.
- Not confirmed in the docs (marked ⚠️ above): Basenames on Base Sepolia, Durin L2 subname deployment steps, the `BaseVerifyConsumer` package name, the Onchain Registry ABI.
