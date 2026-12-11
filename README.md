<div align="center">

<img src="docs/images/logo.svg" alt="HALO" width="520" />

### Trade stocks with your voice. One AI agent talks, one AI agent says no, and nothing moves until you approve.

**Live app → [halo-one-wine.vercel.app](https://halo-one-wine.vercel.app)** · Base Sepolia · Built for Base **Stocks Maxxing Season** (Agentic Stock Finance)

</div>

---

## 1. Intro

HALO is a voice-first app (PWA) for a stock portfolio held in **your own onchain vault on Base**. You talk; two AI agents work for you:

| Agent | Role | Identity |
|---|---|---|
| **Calliope** | Listens and proposes: *"buy 50 cents of Nvidia"*, *"invest $1 in AI"*, *"borrow against my Apple"*. Sends the transaction. | [`calliope.basetest.eth`](https://www.base.org/name/calliope.basetest.eth) · ERC-8004 agent **#11165** |
| **Selene** | The guardian. Checks every idea against **your** rules in code, cuts it or refuses it, and only signs what passes. | [`selene.basetest.eth`](https://www.base.org/name/selene.basetest.eth) · ERC-8004 agent **#11166** |
| **You** | Approve with a double-tap, by saying *"confirm 42"*, or with **Face ID** (passkey) for anything above your limit. | `you.basetest.eth` |

The vault only moves money with **three signatures**: Calliope, Selene and you. It checks your rules **again on chain**, where they live as text records on your Basename. Every decision, and every rejection, becomes its own public **Basename** you can open on base.org.

---

## 2. The problem

Tokenized stocks on Base (Coinbase's `NVDAc`, `AAPLc`, … backed 1:1 by real shares) make stocks programmable, so AI agents can now trade them. That raises three problems:

1. **An AI with your keys is a risk.** One hallucination, prompt injection or bad tool call and your money moves. Most "AI trading agents" are one model holding one key.
2. **Rules in a prompt aren't rules.** "Never put more than 15% in one stock" written in a system prompt is a suggestion. Nothing stops the transaction.
3. **No accountability.** When an agent trades, there's usually no durable, public record of *who* proposed it, *who* checked it, *why*, and *who* approved it. It sits in a server log, if anywhere.

On top of that, trading apps are screens full of numbers. Most people want to *say* what they want ("put $20 in Nvidia", "am I safe on my loan?") and get a straight answer.

---

## 3. The solution

**Two agents that check each other, rules the chain enforces, and a public record of every decision.**

- **Voice in, one clear proposal out.** Calliope turns what you say into one concrete plan (BUY / SELL / BORROW / REPAY / PROTECT, a basket, or a rebalance).
- **A second agent whose job is to say no.** Selene runs a checklist in code: price freshness, your per-trade, daily, position and loan limits, loan health, market hours and corporate actions. She **AGREEs**, **AMENDs** (only ever smaller) or **REJECTs**.
- **Voice ID: only your voice gives orders.** You read 3 phrases once; Microsoft's open WavLM speaker-verification model turns them into a voiceprint on your device (no audio uploaded). Commands and spoken approvals from any other voice are ignored, and the confirm code is shown only on your screen, never spoken.
- **Three signatures.** Calliope sends, Selene signs (EIP-712), you approve with your device key or Face ID. No single party, human or AI, can move money alone.
- **Rules enforced on chain.** Your limits are text records on *your* Basename (`halo.maxTradeUsd`, `halo.maxPositionPct`, `halo.maxLoanPct`, …). The vault parses them on **every** trade and reverts if a plan breaks them, whatever the AI said. Tightening applies at once; **loosening waits 24 hours**.
- **Every decision is a Basename.** `N-calliope.basetest.eth` holds what Calliope proposed, what Selene decided, how you approved, the result and the transaction hash. Rejections become `N-rejected.basetest.eth`. Only the vault (and the rejection log) can write them; no one can edit them.
- **Borrow without selling.** Borrow real USDC on **Morpho Blue** against your stocks. Selene watches the loan and, when you say *"protect my loan"*, sells just enough collateral to repay in one transaction.

### Things you can say

| You say | What happens |
|---|---|
| "Buy 50 cents of Tesla" / "Sell half my Nvidia" | Single trade, checked, approved, executed |
| "Invest 30 cents in AI stocks" | **Basket:** Nvidia + Microsoft + Palantir, each checked in turn, one approval |
| "Rebalance my stocks" / "Rebalance to 50% Apple, 50% Amazon" | **Rebalance:** HALO computes the sells and buys in code (equal weights by default, loan collateral left alone), sells first, each step checked by Selene, one approval |
| "Borrow a dollar against my Apple" | Posts Apple as collateral on Morpho, borrows USDC (needs Base Verify) |
| "Repay my loan" / "Protect my loan" | Repays, or sells just enough collateral to bring the loan level down |
| "Set my max trade to 20 dollars" | **Rules by voice**, written to your Basename after Face ID |
| "Withdraw 50 cents to my wallet" | Owner-only withdrawal, approved with Face ID |
| "Why did we buy Nvidia?" | Calliope answers **from the onchain decision records** and names them |

Selene also sends **push alerts**: loan risk near Morpho's 77% line, a **morning briefing** at the US open and a **closing summary**.

---

## 4. How it works

```
 you speak ─► /api/talk ─► Calliope (LLM, Groq) proposes one plan
                        └► Selene: checklist in code + LLM verdict ─► AGREE / AMEND / REJECT
                                                                        │
               ◄── proposal card (EIP-712 plan + sealed ticket) ◄───────┘   REJECT ─► N-rejected.basetest.eth
 you approve (device key, or Face ID = Base Account passkey)
     └► /api/execute ─► Selene signs ─► Calliope sends ─► HaloVault.execute(plan)
                                                         ├─ Calliope sent it? Selene signed? You approved?
                                                         ├─ name held and not expired? (fails closed)
                                                         ├─ your rules, read live from your Basename
                                                         ├─ StockMarket (buy/sell) or Morpho Blue (borrow/repay/protect)
                                                         └─ HaloBasenames records N-calliope.basetest.eth
```

**Scheduled jobs on Vercel** (no laptop needed): `/api/cron/mirror` keeps all 236 prices fresh, with a closed-market heartbeat so trading works over weekends, and `/api/cron/alerts` sends push alerts and briefings.

---

## 5. Basenames for the agents and why

HALO uses Basenames as more than a nickname: they hold the **agents' identities**, the **user's rules** and the **decision log**, all on Base's official Basenames contracts on Base Sepolia ([listed in base/basenames](https://github.com/base/basenames#base-sepolia)).

| Name | What it is | Why it is a Basename |
|---|---|---|
| [`calliope.basetest.eth`](https://www.base.org/name/calliope.basetest.eth) | Calliope's identity. Its **address record is the only address the vault accepts as the sender**. | Rotate Calliope's key by changing one record, with no redeploy. Anyone can check who the agent is. |
| [`selene.basetest.eth`](https://www.base.org/name/selene.basetest.eth) | Selene's identity. Its **address record is the only key whose signature counts as the check**. | Same: verifiable, rotatable, public. |
| [`suguvault.basetest.eth`](https://www.base.org/name/suguvault.basetest.eth) | A user's vault. **Text records hold the rules**: `halo.maxTradeUsd=100`, `halo.maxDailyUsd=300`, `halo.maxPositionPct=15`, `halo.maxLoanPct=40`, `halo.passkeyAboveUsd=50`, `halo.allowed=BUY,SELL,…` | Rules you can read on base.org, enforced by the vault on every trade. Loosening waits 24 h. |
| [`15-calliope.basetest.eth`](https://www.base.org/name/15-calliope.basetest.eth) | One decision: proposal, Selene's verdict and reason, approval method, result, tx hash, plan hash, time | A permanent, public, uneditable audit trail, readable by any wallet or explorer. |
| [`2-rejected.basetest.eth`](https://www.base.org/name/2-rejected.basetest.eth) | One rejection: what was proposed, who said no (`selene.basetest.eth` or `you`), and why | Refusals are part of the record too, not just trades. |

**Safety built on the names:**
- If a user's name **expires or is lost, the vault fails closed** (pauses). Anyone can renew it (`HaloBasenames.renew`).
- `halo.paused` on `calliope.basetest.eth` is a global kill switch.
- The names contract owns the decision and rule names, so the agents can't edit history.

> **About the onchain score on base.org:** profile pages for these names show **0/100**. base.org's score only counts **Ethereum and Base mainnet** transactions (see `UsernameProfileSectionHeatmap` in base/web); Base Sepolia activity isn't counted. The names, records and decisions themselves are all live and readable on base.org.

---

## 6. The vault and borrowing on Morpho

**One vault per user** ([`HaloVault.sol`](contracts/src/HaloVault.sol)), created by [`HaloVaultFactory.sol`](contracts/src/HaloVaultFactory.sol) when you claim your name. It holds your USDC and stock tokens; no server holds your money.

`execute(plan)` checks, in order:
1. the sender is Calliope (from `calliope.basetest.eth`),
2. not paused, the name is held and not expired, the deadline hasn't passed, and the nonce is correct (no replays),
3. Selene's EIP-712 signature (key from `selene.basetest.eth`),
4. your approval: device key, or the passkey wallet (ERC-1271), which is **required above your passkey limit**,
5. your rules from your Basename: action allowed, max per trade, max per day, max % in one stock, max loan %.

If any check fails, the transaction reverts and nothing moves. **Withdraw is owner-only**; the agents can never take money out.

**Morpho Blue** (the real protocol, `0xBBBB…FFCb`): HALO created **236 Morpho markets**, one per stock. Collateral is the stock token, the loan is **real USDC**, the oracle is the stock's price feed, the liquidation line (LLTV) is **77%**, and interest comes from the **AdaptiveCurve** rate model.

- **BORROW**: requires **Base Verify** (a verified human), a fresh price, and staying under your max loan % (default 40%). The vault posts collateral and borrows USDC; you keep the stock.
- **REPAY**: repays by shares when clearing the loan, so no dust is left.
- **PROTECT**: a flash deleverage. Morpho lowers the debt first, then calls the vault back (`onMorphoRepay`), which withdraws just enough collateral, sells it and pays Morpho, all in one transaction. It works even close to liquidation, and reverts if the loan level would get worse.

---

## 7. Screenshots

### The agents
![Meet the agents: Calliope and Selene](docs/images/landing-agents.png)

### Talking to Calliope
![Listen page with Calliope, Selene and the vault](docs/images/app-listen.png)

### Every decision on chain
![Decision log](docs/images/app-decisions.png)

### A decision record: `12-calliope.basetest.eth` (PROTECT)
![Decision record 12-calliope.basetest.eth](docs/images/name-decision.png)

### A rejection record: `2-rejected.basetest.eth`
![Rejection record](docs/images/name-rejection.png)

### Your rules live on your Basename: `suguvault.basetest.eth`
![Vault Basename with rules](docs/images/name-vault-rules.png)

### The agents' Basenames on base.org
| `calliope.basetest.eth` | `selene.basetest.eth` |
|---|---|
| ![calliope on base.org](docs/images/baseorg-calliope.png) | ![selene on base.org](docs/images/baseorg-selene.png) |

| Decision `15-calliope.basetest.eth` on base.org | Vault `suguvault.basetest.eth` on base.org |
|---|---|
| ![decision on base.org](docs/images/baseorg-decision.png) | ![vault on base.org](docs/images/baseorg-vault.png) |

### Real tokenized stocks, live prices
| Landing | In the app |
|---|---|
| ![stocks on landing](docs/images/landing-stocks.png) | ![stocks in app](docs/images/app-stocks.png) |

---

## 8. Deployments, contracts and transaction hashes

**App:** https://halo-one-wine.vercel.app (Vercel) · **Network:** Base Sepolia (chain id 84532) · **Repo:** https://github.com/Suganthan96/halo

### HALO contracts

| Contract | Address | Creation tx |
|---|---|---|
| **HaloBasenames** (rules, agent identities, decision log) | [`0x528e16a9E33d0a1d68a6F3F85255C36128875EDB`](https://sepolia.basescan.org/address/0x528e16a9E33d0a1d68a6F3F85255C36128875EDB) | [`0x5edf9307…f059`](https://sepolia.basescan.org/tx/0x5edf93072d3f870544428077aff8b39c562478f12e9640d333bc37befae5f059) |
| **HaloVaultFactory** | [`0xA175Bb88EB94500F0e587E6e90f5b83247eB9cfF`](https://sepolia.basescan.org/address/0xA175Bb88EB94500F0e587E6e90f5b83247eB9cfF) | [`0xd0c38fd6…1fda`](https://sepolia.basescan.org/tx/0xd0c38fd664002e4089db508760abed59cb59c8edb70a75a1338d505fd3411fda) |
| **HaloVault** implementation | [`0x1271c97A464D436CbC01e350012cF5916B30B2c6`](https://sepolia.basescan.org/address/0x1271c97A464D436CbC01e350012cF5916B30B2c6) | same as factory |
| **HaloRejections** (`N-rejected.basetest.eth`) | [`0x67ed21FA05B006F49e8281e0CD41e14C3dFb980b`](https://sepolia.basescan.org/address/0x67ed21FA05B006F49e8281e0CD41e14C3dFb980b) | [`0x54f7c110…1ee7`](https://sepolia.basescan.org/tx/0x54f7c1102f7a20ff3b2ec28197be2cf16a8605e518232578487c243c88d91ee7) |
| **StockMarket** (testnet buy/sell at price ± 0.30%) | [`0x3bD3794B120Dbe1cbf85d2C870b84DefFC618f14`](https://sepolia.basescan.org/address/0x3bD3794B120Dbe1cbf85d2C870b84DefFC618f14) | [`0x8152c31e…f1a3`](https://sepolia.basescan.org/tx/0x8152c31e72f2d3cebe56d1e06a7a6607b6559e2020784508fac46a2cadd7f1a3) |
| **HaloVerifyLink** (Base Verify gate for borrowing; links a verified Base Account to a passkey-owned vault) | [`0x685D4D3d67B44f68a1c307691Da5d14dfa4865C4`](https://sepolia.basescan.org/address/0x685D4D3d67B44f68a1c307691Da5d14dfa4865C4) | [`0xccf3d025…0561`](https://sepolia.basescan.org/tx/0xccf3d02584935da4be2fa39e5a941bde5554f63b5bb209541d7d4f2bbce60561) |
| **HaloVerify v1** (Base Verify gate, first version) | [`0xD684ad8E765aD7894812d5BAf04Ff1dBF2bdA08E`](https://sepolia.basescan.org/address/0xD684ad8E765aD7894812d5BAf04Ff1dBF2bdA08E) | [`0x66946d60…d04e`](https://sepolia.basescan.org/tx/0x66946d60dda165f69606030506a931ba23ab3e370be0f8d78ba0554dc188d04e) |
| **HaloRevenue** (x402 revenue split) | [`0x047cB4b739b8542f3D681752abf2A781859b1b33`](https://sepolia.basescan.org/address/0x047cB4b739b8542f3D681752abf2A781859b1b33) | [`0xee549022…5d08`](https://sepolia.basescan.org/tx/0xee549022a4875c76591d63f2b040e402e31785d507ca66ffd897dbf6ebac5d08) |
| **MirrorBatch** (price mirror, 236 feeds) | [`0x377eE764E7191FAa934a5DB81b7EAd49c0914f81`](https://sepolia.basescan.org/address/0x377eE764E7191FAa934a5DB81b7EAd49c0914f81) | [`0x3a1a789c…c09a`](https://sepolia.basescan.org/tx/0x3a1a789c42d2accbcf377c78f18655c26211ff6a44ac22acf4413f5a32dac09a) |
| Example user vault (`suguvault.basetest.eth`) | [`0xFb01ef436c4d9c75dC4f90FecDBC61ef5c61112C`](https://sepolia.basescan.org/address/0xFb01ef436c4d9c75dC4f90FecDBC61ef5c61112C) | [`0xf7e9968b…c839`](https://sepolia.basescan.org/tx/0xf7e9968bab4185763c24d85123281caa57d524cc3d9b664ed69c7085773dc839) |

### Real protocols used

| Protocol | Address |
|---|---|
| Circle **USDC** (Base Sepolia) | [`0x036CbD53842c5426634e7929541eC2318f3dCF7e`](https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e) |
| **Morpho Blue** | [`0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb`](https://sepolia.basescan.org/address/0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb) |
| Morpho **AdaptiveCurve IRM** | [`0x46415998764C29aB2a25CbeA6254146D50D22687`](https://sepolia.basescan.org/address/0x46415998764C29aB2a25CbeA6254146D50D22687) |
| **Basenames** Registry / Registrar / Controller / L2Resolver | [`0x1493…2735`](https://sepolia.basescan.org/address/0x1493b2567056c2181630115660963E13A8E32735) · [`0xA0c7…5794`](https://sepolia.basescan.org/address/0xA0c70ec36c010B55E3C434D6c6EbEEC50c705794) · [`0x49aE…9581`](https://sepolia.basescan.org/address/0x49aE3cC2e3AA768B1e5654f5D3C6002144A59581) · [`0x6533…7eBA`](https://sepolia.basescan.org/address/0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA) |
| **Base Verify** registry | [`0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02`](https://sepolia.basescan.org/address/0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02) |
| **ERC-8004** Identity Registry | [`0x8004A818BFB912233c491871b3d84c89A494BD9e`](https://sepolia.basescan.org/address/0x8004A818BFB912233c491871b3d84c89A494BD9e) |

### Agents

| Agent | Basename | Address | ERC-8004 registration |
|---|---|---|---|
| Calliope | [`calliope.basetest.eth`](https://www.base.org/name/calliope.basetest.eth) | [`0x98C13Eb0CE39ADDf1342C1227A7c096eA544ca72`](https://sepolia.basescan.org/address/0x98C13Eb0CE39ADDf1342C1227A7c096eA544ca72) | agent #11165 · [`0x699043b5…d6df`](https://sepolia.basescan.org/tx/0x699043b53b494a07710d89547da61d914311c394556f6eaee8c1e7a343ebd6df) |
| Selene | [`selene.basetest.eth`](https://www.base.org/name/selene.basetest.eth) | [`0x3fF7310Ec9971e96dD2Ff0995d97C056216558AE`](https://sepolia.basescan.org/address/0x3fF7310Ec9971e96dD2Ff0995d97C056216558AE) | agent #11166 · [`0x03400884…f82b`](https://sepolia.basescan.org/tx/0x034008848bacef2e0e22351e0c341ef4b66aa94bfcebd20c461d31291dd3f82b) |

### Live decisions (each one is a Basename and a real transaction)

| # | Decision Basename | Action | Result (written by the vault) | Approved by | Tx |
|---|---|---|---|---|---|
| 1 | [`1-calliope.basetest.eth`](https://www.base.org/name/1-calliope.basetest.eth) | BUY | bought 0.000751 NVDAc for $0.10 | **passkey (Face ID)** | [`0x665277bb…3929`](https://sepolia.basescan.org/tx/0x665277bb5a6631b8884be3cbada5713a0ed4123dc062d20b732f7f29ec933929) |
| 2 | [`2-calliope.basetest.eth`](https://www.base.org/name/2-calliope.basetest.eth) | BUY | bought 0.000749 NVDAc for $0.10 | **passkey (Face ID)** | [`0x443e8da3…8fe2`](https://sepolia.basescan.org/tx/0x443e8da3658a0c2b8f0c67947fcc9691f9ca1b98ab32ababdad205001b808fe2) |
| 3 | [`3-calliope.basetest.eth`](https://www.base.org/name/3-calliope.basetest.eth) | BUY | bought 0.002249 NVDAc for $0.30 | device key | [`0x96dbc8af…0c40`](https://sepolia.basescan.org/tx/0x96dbc8af8372a5bef39b234afd87621f35774a5d4dfe7b7b5214fce5d30f0c40) |
| 4 | [`4-calliope.basetest.eth`](https://www.base.org/name/4-calliope.basetest.eth) | BUY | bought 0.000856 AAPLc for $0.30 | device key | [`0x2094e36c…81f5`](https://sepolia.basescan.org/tx/0x2094e36cb3ef5db2091e0ee23afe50b1e237ceb23b54663e7fa75c4982ae81f5) |
| 5 | [`5-calliope.basetest.eth`](https://www.base.org/name/5-calliope.basetest.eth) | **BORROW** | borrowed $0.10 on Morpho at 33.4% LTV, 0.002249 NVDAc posted | device key | [`0x503587d5…9386`](https://sepolia.basescan.org/tx/0x503587d591ec404f056b4d501fcebdb37a2147dfb111324782cbdbf62bff9386) |
| 6 | [`6-calliope.basetest.eth`](https://www.base.org/name/6-calliope.basetest.eth) | BUY | bought 0.000283 TSLAc for $0.10 | device key | [`0xf00563bf…161d`](https://sepolia.basescan.org/tx/0xf00563bf647f78f802747bd58bf6f92f8648a2eb048b85ae2623f94d6326161d) |
| 7 | [`7-calliope.basetest.eth`](https://www.base.org/name/7-calliope.basetest.eth) | **REPAY** | repaid $0.10 on Morpho, loan left $0.00 | device key | [`0xe6b74832…cb68`](https://sepolia.basescan.org/tx/0xe6b748328740a8dac8e4cc3c3305be217fa73a5f81972aa91001655ee44ecb68) |
| 8 | [`8-calliope.basetest.eth`](https://www.base.org/name/8-calliope.basetest.eth) | BUY | bought 0.000784 TSLAc for $0.27 | device key | [`0x5ab51760…34c6`](https://sepolia.basescan.org/tx/0x5ab5176077cd39fd0f748ee886c6ae383ee5ca2e9db8c56269be00517ad234c6) |
| 9 | [`9-calliope.basetest.eth`](https://www.base.org/name/9-calliope.basetest.eth) | BUY | bought 0.000828 MSFTc for $0.37 | device key | [`0xc749c87a…797f`](https://sepolia.basescan.org/tx/0xc749c87aaf36a7bdbc27232c8a4d06d13f90d3a7323c48f4b0c2c5a80582797f) |
| 10 | [`10-calliope.basetest.eth`](https://www.base.org/name/10-calliope.basetest.eth) | **SELL** | sold 0.000820 MSFTc for $0.36 | device key | [`0x67c2cb52…400c`](https://sepolia.basescan.org/tx/0x67c2cb529760c62a036a09471831e0378704d07fc34211764e7d258dfaad400c) |
| 11 | [`11-calliope.basetest.eth`](https://www.base.org/name/11-calliope.basetest.eth) | **BORROW** | borrowed $0.10 on Morpho at 33.2% LTV | device key | [`0x474533eb…d031`](https://sepolia.basescan.org/tx/0x474533eb9b883dd51f97120390c04d9a3972310684104c2066d1074f9a31d031) |
| 12 | [`12-calliope.basetest.eth`](https://www.base.org/name/12-calliope.basetest.eth) | **PROTECT** | sold 0.000750 NVDAc collateral for $0.09, LTV 33.2% → 0.0% | device key | [`0x65426e57…8b8e`](https://sepolia.basescan.org/tx/0x65426e57c03b463d5d61d745f02947bbe05b2a825e9f0169fcc9a28738728b8e) |
| 13 | [`13-calliope.basetest.eth`](https://www.base.org/name/13-calliope.basetest.eth) | BUY (basket 1/3) | bought 0.000746 NVDAc for $0.10 | device key | [`0x67b81337…1c28`](https://sepolia.basescan.org/tx/0x67b81337d8d99132932c88a3d0e4a4a38ef9db613b0eda8dcd13502b9d421c28) |
| 14 | [`14-calliope.basetest.eth`](https://www.base.org/name/14-calliope.basetest.eth) | BUY (basket 2/3) | bought 0.000219 MSFTc for $0.10 | device key | [`0xe44d74d6…95a1`](https://sepolia.basescan.org/tx/0xe44d74d6c607ec2abba60f6554e92126e97486f4d73797b5aeebe815f2c495a1) |
| 15 | [`15-calliope.basetest.eth`](https://www.base.org/name/15-calliope.basetest.eth) | BUY (basket 3/3) | bought 0.000529 PLTRc for $0.10 | device key | [`0xd2359670…0fa9`](https://sepolia.basescan.org/tx/0xd2359670f5932540380c47faa218cdca6bb76d0872874e09324e6605c7cd0fa9) |

Decisions 1–2 belong to `halo-demo.basetest.eth`; 3–15 belong to `suguvault.basetest.eth`. Decisions 13–15 came from **one sentence**: *"invest 30 cents in AI stocks, split across nvidia, microsoft and palantir"*, approved once.

### Rejections

| Rejection Basename | What | Who said no | Tx |
|---|---|---|---|
| [`1-rejected.basetest.eth`](https://www.base.org/name/1-rejected.basetest.eth) | BUY $0.20 AMZNc | you (signed with your device key) | [`0x547ad558…8352`](https://sepolia.basescan.org/tx/0x547ad558bc455cea4792e7a48e7c798fdcc52a4fbef07004ba3f4aa52b308352) |
| [`2-rejected.basetest.eth`](https://www.base.org/name/2-rejected.basetest.eth) | BUY $2 TSLAc: "That would put most of your money in one stock; your limit is 15%." | `selene.basetest.eth` | [`0xe523a591…cef34`](https://sepolia.basescan.org/tx/0xe523a5912bec9ad76d5c1209221a1eb1f3ab92cd8543792333e4a938ab7cef34) |

---

## 9. Why this matters for Base

- **Agentic finance needs guardrails, and Base has the primitives for them.** HALO shows a pattern any agent app on Base can reuse: *agent proposes → second agent checks → human approves → contract enforces rules from a Basename → decision recorded as a Basename.*
- **Basenames become infrastructure, not just names.** Agent identity (address records), user policy (text records) and an audit log (one name per decision) are all readable by any wallet, explorer or other agent, and editable only through the contract.
- **Tokenized stocks get a safe, human front door.** Coinbase's tokenized stocks on Base are programmable equities. HALO puts voice, limits and lending on top, so a normal person can say "put $20 in Nvidia" and stay protected.
- **It composes the Base stack end to end:**
  - Circle USDC
  - Morpho Blue for loans
  - Base Account passkeys (Face ID approvals)
  - Base Verify (verified humans before borrowing)
  - ERC-8004 agent identity
  - Basenames for identity, rules and records
  - Builder-code attribution on transactions
  - x402 for paid market briefs
- **Accountability by default.** Every trade *and every refusal* is public and permanent. That's what lets people trust an AI with money.
- **Cheap enough to work at small amounts.** Base fees make $0.10 trades, per-decision names and second-agent checks practical.

---

## 10. Code map

| Area | File |
|---|---|
| Vault (3 signatures, rules, Morpho) | [`contracts/src/HaloVault.sol`](contracts/src/HaloVault.sol) |
| Basenames: identities, rules, decision names, fail-closed, renew | [`contracts/src/HaloBasenames.sol`](contracts/src/HaloBasenames.sol) |
| Rejection log (`N-rejected.basetest.eth`) | [`contracts/src/HaloRejections.sol`](contracts/src/HaloRejections.sol) |
| Vault factory + loan markets | [`contracts/src/HaloVaultFactory.sol`](contracts/src/HaloVaultFactory.sol) |
| Base Verify gate | [`contracts/src/HaloVerifyLink.sol`](contracts/src/HaloVerifyLink.sol), [`contracts/src/HaloVerify.sol`](contracts/src/HaloVerify.sol) |
| Testnet stock market + price mirror | [`contracts/src/StockMarket.sol`](contracts/src/StockMarket.sol) · [`contracts/src/NavMirrorFeed.sol`](contracts/src/NavMirrorFeed.sol) |
| Contract tests (40, forked Base Sepolia with real Basenames) | [`contracts/test/Halo.t.sol`](contracts/test/Halo.t.sol) |
| Deploy scripts | [`contracts/script/`](contracts/script/) |
| Calliope + Selene (prompts, debate, baskets) | [`web/src/lib/agents/agents.ts`](web/src/lib/agents/agents.ts) |
| Selene's checklist in code | [`web/src/lib/agents/checks.ts`](web/src/lib/agents/checks.ts) |
| Rules and withdraw by voice | [`web/src/lib/agents/owner-actions.ts`](web/src/lib/agents/owner-actions.ts) |
| Talk / execute / reject APIs | [`web/src/app/api/talk/route.ts`](web/src/app/api/talk/route.ts) · [`execute`](web/src/app/api/execute/route.ts) · [`reject`](web/src/app/api/reject/route.ts) |
| Passkey (Base Account): sign-in, approvals, sendCalls | [`web/src/lib/passkey.ts`](web/src/lib/passkey.ts) |
| Reading Basenames and decisions | [`web/src/lib/names.ts`](web/src/lib/names.ts) · [`web/src/lib/decisions.ts`](web/src/lib/decisions.ts) |
| Price mirror + heartbeat (Vercel cron) | [`web/src/lib/mirror.ts`](web/src/lib/mirror.ts) · [`web/src/app/api/cron/`](web/src/app/api/cron/) |
| Push alerts + morning briefing | [`web/src/lib/alerts.ts`](web/src/lib/alerts.ts) · [`web/src/lib/briefing.ts`](web/src/lib/briefing.ts) |
| Voice screen + robots | [`web/src/components/listen-screen.tsx`](web/src/components/listen-screen.tsx) · [`web/src/components/agent-bots.tsx`](web/src/components/agent-bots.tsx) |
| Full design notes | [`HALO.md`](HALO.md) |

---

## 11. Run it yourself

```bash
# contracts (Foundry; tests fork Base Sepolia and use the real Basenames)
cd contracts
forge test

# app (Next.js)
cd web
pnpm install
cp .env.example .env.local   # agent keys, GROQ_API_KEY, OPENROUTER_API_KEY, VAPID keys, CRON_SECRET
pnpm dev                     # http://localhost:3000
```

Handy scripts in `web/scripts/`:
- `e2e-app.mjs "<sentence>"` drives talk → approve → execute against the real chain.
- `mirror-prices.mjs --loop` runs the local price mirror.
- `demo-decision.mjs` creates one decision.

---

## 12. What is real and what is testnet-only

| Real on Base Sepolia | Testnet stand-in |
|---|---|
| Circle USDC, Morpho Blue + AdaptiveCurve IRM, Base Verify, Basenames, ERC-8004, Base Account passkeys | **Stock tokens** (`NVDAc`, `AAPLc`, …): Coinbase's real tokenized stocks exist only on **Base mainnet**, so HALO issues stand-ins on Sepolia at the **real price** |
| Prices: **Chainlink** NAV for 13 stocks; live exchange price × Coinbase multiplier for the other 223 | The Sepolia **price feeds** are mirrors of those real prices (with a closed-market heartbeat) |

On mainnet, the vault would point at Coinbase's real token addresses and Chainlink feeds. The rules, agents, approvals and Basenames stay the same.

**Safety summary:**
- Rules are enforced by the vault on chain.
- Three signatures per trade.
- Plans expire and nonces stop replays.
- An expired or lost name fails closed.
- Loosening a rule waits 24 h.
- Only the owner can withdraw.
- Testnet only.
