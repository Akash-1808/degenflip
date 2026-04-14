# DegenFlip

Provably fair coin flip on Stellar. Choose heads or tails, bet 0.1–10 XLM, win 1.96× your bet or lose it all. Result determined on-chain using ledger timestamp entropy. 2% house edge. Every flip is a verifiable transaction.

## Live Links

| | |
|---|---|
| **Frontend** | `https://degenflip-app.vercel.app` |
| **Contract** | `https://stellar.expert/explorer/testnet/contract/CCX4BWZRETLXAZUHJRNXJLCYSETK6IHHYO6LRZFNHLRA6RIZS25CI3SA` |

## How It Works

1. Player calls `flip(choice, bet, xlm_token)`
2. Contract collects bet, calculates entropy: `ledger_timestamp XOR (flip_count × ledger_sequence)`
3. `coin = entropy % 2` — 0 = heads, 1 = tails
4. If player's choice matches: payout = `bet × 2 × 0.98` transferred immediately
5. If wrong: bet stays in the house bank

## Why This Project Matters

This project turns a familiar real-world workflow into a verifiable on-chain primitive on Stellar: transparent state transitions, user-authenticated actions, and deterministic outcomes.

## Architecture

- **Smart Contract Layer**: Soroban contract enforces business rules, authorization, and state transitions.
- **Client Layer**: React + Vite frontend handles wallet UX, transaction composition, and real-time status views.
- **Wallet/Auth Layer**: Freighter signs every state-changing action so operations are attributable and non-repudiable.
- **Infra Layer**: Stellar Testnet + Soroban RPC for execution; Vercel for frontend hosting.
## Contract Functions

```rust
initialize(admin, xlm_token, deposit: i128)
top_up(admin, xlm_token, amount: i128)
flip(player, choice: FlipSide, bet: i128, xlm_token) -> FlipResult
withdraw(admin, amount: i128, xlm_token)
stats() -> (flips: u64, wins: u64, wagered: i128, paid_out: i128)
bank_balance(xlm_token) -> i128
```

## Stack

| Layer | Tech |
|---|---|
| Contract | Rust + Soroban SDK v22 |
| Network | Stellar Testnet |
| Frontend | React 18 + Vite |
| Wallet | Freighter API 6.0.1 |
| Stellar SDK | 14.6.1 |
| Hosting | Vercel |

## Run Locally

```bash
chmod +x scripts/deploy.sh && ./scripts/deploy.sh
cd frontend && npm install && npm run dev
```



