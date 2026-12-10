# HALO: talk to your money

**Live app:** https://halo-one-wine.vercel.app · Base Sepolia · built for Base *Stocks Maxxing Season* (Agentic Stock Finance)

HALO is a voice app (PWA) for a stock portfolio held in your own onchain vault. Two AI agents look after it:

- **Calliope** (Groq) listens and proposes: *"buy $20 of Nvidia"*, *"invest $1 in AI"*, *"borrow against my Apple"*.
- **Selene** (OpenRouter + rules in code) checks every idea against **your rules** and says yes, amends it, or says no.
- **You** approve with a double-tap, *"confirm 42"*, or **Face ID** (passkey) for anything above your limit.
- **The vault** checks three signatures (Calliope, Selene and you) and your rules again on chain, then trades.

Every decision, and every rejection, becomes a public **Basename** you can open on base.org.

## What is real

| Piece | What it uses |
|---|---|
| Money | Circle **USDC** on Base Sepolia |
| Stocks | 236 Coinbase tokenized stocks (`NVDAc`, `AAPLc`, …) priced from **Chainlink** NAV feeds (13) and live exchange prices × Coinbase multipliers (223), mirrored onto Base Sepolia |
| Loans | **Morpho Blue** markets (borrow USDC against a stock without selling) |
| Identity | **Basenames**: your vault `you.basetest.eth`, the agents `calliope.basetest.eth` / `selene.basetest.eth`, decisions `N-calliope.basetest.eth`, rejections `N-rejected.basetest.eth` |
| Rules | Text records on your Basename (`halo.maxTradeUsd`, `halo.maxPositionPct`, …), parsed **on chain on every trade**. Tightening applies at once; loosening waits 24 h. |
| People check | **Base Verify** (required to borrow) |
| Agent identity | **ERC-8004** registry entries for Calliope and Selene |
| Owner wallet | **Base Account** passkey smart wallet (Face ID / Touch ID) |

## Things to say

- "Buy 50 cents of Tesla" / "Sell half my Nvidia"
- "Invest 30 cents in AI stocks": a **basket**, each stock checked against your rules, one approval
- "Borrow a dollar against my Apple" / "Repay my loan" / "Protect my loan"
- "Set my max trade to 20 dollars": **rules by voice**, written to your Basename with Face ID
- "Withdraw 50 cents to my wallet": **withdraw** with Face ID
- "Why did we buy Nvidia?": Calliope answers **from the on-chain decision log**
- "How's the market?": prices, market hours, closed-market notes

Selene also sends **push alerts**: loan risk, a **morning briefing** at the US open, and a **closing summary**.

## Architecture

```
voice → /api/talk ── Calliope (LLM) proposes
                   └─ Selene: checks in code (rules, prices, loan health) + LLM verdict
        ← proposal (EIP-712 plan, sealed ticket)
you approve (device key or passkey) → /api/execute → Selene signs, Calliope sends
                                     → HaloVault: 3 signatures + Basename rules → StockMarket / Morpho
                                     → HaloBasenames: records N-calliope.basetest.eth
```

Scheduled jobs on Vercel (no laptop needed), every 15 minutes:
`/api/cron/mirror` mirrors all 236 prices, with a closed-market heartbeat so trading works over weekends, and `/api/cron/alerts` sends push alerts and briefings. `/api/talk` also refreshes stale prices after it answers.

## Contracts (Base Sepolia)

| Contract | Address |
|---|---|
| HaloBasenames (rules, names, decision log) | `0x528e16a9E33d0a1d68a6F3F85255C36128875EDB` |
| HaloVaultFactory | `0xA175Bb88EB94500F0e587E6e90f5b83247eB9cfF` |
| HaloVault implementation | `0x1271c97A464D436CbC01e350012cF5916B30B2c6` |
| HaloRejections | `0x67ed21FA05B006F49e8281e0CD41e14C3dFb980b` |
| StockMarket | `0x3bD3794B120Dbe1cbf85d2C870b84DefFC618f14` |
| MirrorBatch | `0x377eE764E7191FAa934a5DB81b7EAd49c0914f81` |
| HaloVerify (Base Verify) | `0xD684ad8E765aD7894812d5BAf04Ff1dBF2bdA08E` |
| Morpho Blue | `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb` |
| USDC (Circle) | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |

All addresses: [`contracts/deployments/base-sepolia.json`](contracts/deployments/base-sepolia.json). The design is in [`HALO.md`](HALO.md).

## Run it

```bash
# contracts (Foundry; tests fork Base Sepolia with the real Basenames)
cd contracts && forge test

# app
cd web && pnpm install
cp .env.example .env.local   # agent keys, GROQ_API_KEY, OPENROUTER_API_KEY, VAPID keys
pnpm dev
```

Useful scripts (`web/scripts/`): `mirror-prices.mjs --loop` (local price mirror), `e2e-app.mjs "<sentence>"` (drive talk → approve → execute against the real chain), `demo-decision.mjs`.

## Safety

- Rules are enforced by the vault on chain, not only by the agents. An over-limit plan reverts.
- Three signatures per trade. Calliope alone can't move money, and neither can Selene.
- Plans expire, and nonces stop replays.
- If your Basename expires or is lost, the vault **fails closed** (pauses). Anyone can renew it.
- Loosening a rule waits 24 hours.
- Testnet only.
