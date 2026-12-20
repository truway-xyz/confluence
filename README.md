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

## Live on testnet

| | |
|---|---|
| Router contract | [`CAALUPJJAKLCWW4G4NB5WQQPDKVDFCFBL3M53PDHCO4N2F2FSXWN54ED`](https://stellar.expert/explorer/testnet/contract/CAALUPJJAKLCWW4G4NB5WQQPDKVDFCFBL3M53PDHCO4N2F2FSXWN54ED) |
| USDC | Circle testnet USDC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (the asset Trustless Work recognizes) |
| Reference rates | Reflector fiat oracle on **mainnet** `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` (the testnet feed only carries BRL among our corridors) |
| Pool fee / credit line | 0.5 % per pool-funded order / 2x the agent bond |

First pool-funded order (300 USDC, VES): [pool advance](https://stellar.expert/explorer/testnet/tx/d47d2c15e5d87a0423d05db90c89883435ae74b3bbd3bba8d0ddec3cb316699d) · [repayment plus 1.5 USDC fee](https://stellar.expert/explorer/testnet/tx/d4a44e6772e568d66142bb78c39411a8cfb5155ba65d593f302b137c82cd4130). Treasury share value went from 1.000000 to 1.000300.

## What the agent decides

Same engine, four corridors, live Reflector rates:

| Order | Winner | Why |
|---|---|---|
| 300 USDC cash in, VES | P2P agent with pool credit | The agent holds 50 USDC; the pool lends the rest against its bond. No ramp offers VES cash in. |
| 40 USDC cash in, VES | P2P agent, own funds | Cheaper than borrowing from the pool. |
| 200 USDC cash out, COP | Bitso (existing ramp) | Lowest published cost. The router is not biased toward its own agents. |
| 100 USDC cash in, CLP | CLPX (existing ramp) | Slightly cheaper than the P2P agent. |
| 500 USDC cash out, BRL | P2P agent | Tighter spread than the ramp estimate. |

Every quote says where its numbers come from: `published` (provider fee schedule), `estimate` (provider does not publish fees) or `simulated` (demo P2P quotes).

## Run it

```bash
# contracts
cd contracts && cargo test && stellar contract build

# agent (Node 22+)
cd agent && npm install
./scripts/export-demo-keys.sh        # testnet demo wallets from the Stellar CLI keystore
echo "TW_API_KEY=..." >> .env         # optional: Trustless Work escrow; without it the escrow is simulated
npm run quote -- VES onramp 300       # compare routes
npm run demo -- VES onramp 300        # run one order end to end on testnet
npm start                             # HTTP API on :8787 for the app
```

## Reused and new

Written during the hackathon: the router contract, the routing agent and the app. Adapted from earlier Truway work: the share accounting of Truway's `reserve-vault` (SEP-56) and patterns from the Treasury Keeper agent runtime.

## License

Apache-2.0
