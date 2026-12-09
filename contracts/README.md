# HALO contracts (Base Sepolia)

Real on Base Sepolia: **Circle USDC** `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, **Morpho Blue** `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb`
(AdaptiveCurve IRM `0x4641…2687`, LLTV 77%), **Base Verify** SignerRegistry `0x4f15…1a02`.

HALO-issued only where nothing real exists on testnet (Coinbase tokenized stocks are Base-mainnet only, chain 8453):
the stock tokens (`HaloStock`, 8 decimals, B20-style) and `NavMirrorFeed`, which copies the live mainnet Chainlink NAV
price + timestamp and doubles as the Morpho oracle.

| Contract | Role |
|---|---|
| `HaloNames` | ENS-compatible registry/resolver: agent identities, typed rules (loosening waits 24h), guardian pause, append-only decision log `d42.alice.halo.eth` + `calliope./selene./you./tx.` |
| `HaloVault` | One per user. Runs a plan only with 3 signatures (Calliope sender, Selene EIP-712, your approval key / passkey owner), re-checks rules, trades, borrows/repays/protects on Morpho, writes the decision log |
| `HaloVaultFactory` | Creates vault clones + `label.halo.eth`; lists the Morpho markets |
| `StockMarket` | Buys/sells stand-in stocks for real USDC at NAV ± 0.30%, refuses stale/zero prices |
| `HaloVerify` | Base Verify consumer: one verified X account per borrower |

```bash
forge install --no-git foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.4.0
forge test            # forks Base Sepolia: real Morpho + USDC
forge script script/Deploy.s.sol --rpc-url base_sepolia --broadcast
```
