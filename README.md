# Truway Bridge

**An agentic liquidity router for P2P cash-in and cash-out on Stellar.** Truway Bridge does not try to be one more ramp. For every order it picks the best route among three liquidity sides: bonded P2P agents, the ramps that already exist, and idle company treasuries that earn a fee for lending their USDC.

Built for **Build Your Bridge: Hackathon** (Stellar Chile, Stellar Türkiye, Rise In), track 1. Corridors: **Venezuela (VES), Colombia (COP), Chile (CLP) and Brazil (BRL)**, all in one product.

> Status: hackathon build on Stellar testnet. Not audited. Do not use with real funds.

## Why

In Latin America, the cheapest way in and out of USDC is often a person, not a company. In Venezuela it is almost the only way: no ramp in the Stellar directory offers a VES on-ramp through an API, so people trade P2P on centralized exchanges, with no shared reputation and no protection beyond the platform.

Ramps do exist in Colombia, Brazil and Chile, but their prices, limits and coverage change by corridor and by hour. Meanwhile companies keep USDC idle in their treasuries.

Truway Bridge connects the three:

| Side | Who | What they get |
|---|---|---|
| **P2P agents** | People and desks who already trade P2P | Order flow, an on-chain reputation, and credit from the pool against a bond |
| **Ramps** | Existing anchors and ramp APIs | Orders routed to them when they are the best option |
| **Treasuries** | Companies with idle USDC | A fee on every pool-funded order, with losses covered first by agent bonds |

Truway (budget treasuries with Proof of Spend) is the first client: its users get cash-in and cash-out in four countries without Truway becoming a ramp.

## How it works

```
 user: "I want 100 USDC, I pay in bolivares"
        │
        ▼
 ┌──────────────────────┐   reference rate (VES, COP, CLP, BRL per USD)
 │   Routing agent      │◄── Reflector FX oracle
 │   (agent/)           │◄── P2P agent quotes, ramp quotes, pool liquidity
 └──────────┬───────────┘
            │ best route: P2P agent / P2P agent + pool credit / ramp
            ▼
 ┌──────────────────────┐        ┌───────────────────────┐
 │  bridge-router       │──────► │ Trustless Work escrow │
 │  (Soroban)           │        │ (one per order)       │
 │  pool · bonds ·      │        └───────────────────────┘
 │  ramps · orders      │
 └──────────────────────┘
            │ fiat leg settles off-chain (Pago Movil, Bre-B, Pix, transfer)
            ▼
   complete → agent repays pool + fee     default → bond slashed first
```

1. A **treasury deposits** USDC into the router and receives shares.
2. A **P2P agent bonds** USDC and declares the corridors it serves. Its credit line is a multiple of its bond.
3. The **routing agent** gets a reference rate from Reflector, compares P2P quotes, ramp quotes and pool liquidity, and records the chosen route on-chain with `open_order`.
4. The USDC of each order sits in a **Trustless Work escrow** until the fiat leg is confirmed.
5. On `complete_order`, a pool-funded agent repays the advance plus the pool fee: that fee is the treasury yield. On `default_order`, the agent's bond covers the pool first.

## How it uses Stellar

| Piece | Stellar building block |
|---|---|
| Router, pool shares, bonds, order record | Soroban contract [`contracts/bridge-router`](contracts/bridge-router/src/lib.rs) (soroban-sdk 29) |
| Settlement asset | USDC (Stellar Asset Contract) |
| Order escrow | Trustless Work |
| Reference FX rates for VES, COP, CLP, BRL | Reflector fiat exchange rates oracle |
| Passkey onboarding for users | Passkey Kit / Smart Wallets |

## Repository

| Folder | What |
|---|---|
| [`contracts/`](contracts/) | Soroban workspace with `bridge-router` and its tests |
| [`agent/`](agent/) | Routing agent (TypeScript) |
| [`app/`](app/) | Web app |
| [`docs/`](docs/) | Architecture and design notes |

## Run it

```bash
# contracts
cd contracts
cargo test
stellar contract build
```

Agent and app instructions are in their folders.

## Reused and new

Written during the hackathon: the router contract, the routing agent and the app. Adapted from earlier Truway work: the share accounting of Truway's `reserve-vault` (SEP-56) and patterns from the Treasury Keeper agent runtime.

## License

Apache-2.0
