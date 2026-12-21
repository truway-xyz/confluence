# Confluence

[![CI](https://github.com/truway-xyz/truway-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/truway-xyz/truway-bridge/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/Live_demo-confluence--ece.pages.dev-1E42D8?logo=cloudflarepages&logoColor=white)](https://confluence-ece.pages.dev) [![Stellar](https://img.shields.io/badge/Stellar-testnet-040B24?logo=stellar&logoColor=white)](https://stellar.expert/explorer/testnet) [![Soroban](https://img.shields.io/badge/Soroban-soroban--sdk_29-7D00FF)](contracts/bridge-router) [![Rust](https://img.shields.io/badge/Rust-1.96-B7410E?logo=rust&logoColor=white)](contracts) [![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](agent) [![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](app) [![Vite](https://img.shields.io/badge/Vite-build-646CFF?logo=vite&logoColor=white)](app) [![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=nodedotjs&logoColor=white)](agent)

[![Trustless Work](https://img.shields.io/badge/Trustless_Work-escrow-0E7C66)](https://www.trustlesswork.com) [![Reflector](https://img.shields.io/badge/Reflector-FX_oracle-6B4FBB)](https://reflector.network) [![Blend](https://img.shields.io/badge/Blend-yield-2F6FED)](https://www.blend.capital) [![DeFindex](https://img.shields.io/badge/DeFindex-vaults-1F2A44)](https://www.defindex.io) [![Circle](https://img.shields.io/badge/Circle-USDC-2775CA?logo=circle&logoColor=white)](https://www.circle.com/usdc) [![Stellar Wallets Kit](https://img.shields.io/badge/Stellar_Wallets_Kit-v2-0B1E3F)](https://stellarwalletskit.dev) [![Cloudflare](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflare&logoColor=white)](https://pages.cloudflare.com) [![e2e](https://img.shields.io/badge/e2e-6/6_flows_passing-2EA44F)](agent/src/e2e.ts) [![License](https://img.shields.io/badge/License-Apache_2.0-585B62)](LICENSE)

**One liquidity pool for LatAm cash-in and cash-out, one API for any app, one agent that picks the best route.**

Built for **Build Your Bridge: Hackathon** (Stellar Chile, Stellar Türkiye, Rise In), track 1: Payments & Remittances and DeFi & Savings. Corridors: **Venezuela (VES), Colombia (COP), Chile (CLP) and Brazil (BRL)**, all in one product.

> Status: hackathon build on Stellar testnet. Not audited. Do not use with real funds.

## For judges: see it in 5 minutes

**Live app:** https://confluence-ece.pages.dev (landing and **Documentation** open without a wallet; **Launch app** asks for a testnet wallet signature). The API behind it is the same agent as `npm start`, exposed through a Cloudflare tunnel; if it is down, run it locally with the steps below.

**You need:** Node.js 22+ and npm. A Stellar wallet extension (Freighter, xBull, Albedo, Lobstr…) on **testnet** to sign in to the app. Rust and the Stellar CLI are only needed to rebuild the contract.

**1. Look without installing anything.** Every claim below links to a testnet transaction on Stellar Expert: see [Live on testnet](#live-on-testnet) and [One order, end to end](#one-order-end-to-end-with-a-trustless-work-escrow).

**2. Run the agent and the app** (two terminals, from the repo root):

```bash
cd agent && npm install && npm start        # API on http://localhost:8787 (uses the showcase deployment)
cd app && npm install && npm run dev        # app on http://localhost:5173
```

Open http://localhost:5173, **sign in with your wallet** (you sign a SEP-10 style challenge; it moves no funds), then:
- **Swap:** pick a corridor and amount; the agent quotes every route live. **Confirm** runs a real order on testnet (demo wallets if your account has no test USDC) and shows each step with its transaction.
- **Dashboard:** pool, bonded agents, ramps, live Blend yield, the treasury's real Blend position (supply and withdraw buttons), the router's on-chain activity and every contract with an explorer link.
- **Developers:** create an API key (shown once), then call the API from your terminal with `X-API-Key`.

**3. Deploy your own and run the test suite** (about 3 minutes, all on testnet, no keys to share):

```bash
cd agent
npm run setup      # fresh wallets, Circle test USDC, your own router, seeded pool, agents, ramps, Blend deposit
npm run e2e        # six flows end to end; exits 1 if any check fails
npm run quote -- COP offramp 200     # see the agent compare routes
npm run blend -- status              # treasury position in Blend
```

`setup` writes `agent/.env.demo` (testnet keys) and `agent/deployments.local.json` (your router), both git-ignored; every command then uses your deployment. Without a `TW_API_KEY` in `agent/.env` the escrow step is simulated and labeled; with one, every P2P order runs on a real Trustless Work escrow.

**4. Contract tests** (optional): `cd contracts && cargo test && stellar contract build` (Rust 1.96, target `wasm32v1-none`, Stellar CLI 27). CI runs the same on every PR.

**No contract ID is written in code.** They live in [`agent/deployments.json`](agent/deployments.json) (the showcase deployment), are overridden by `deployments.local.json` after `npm run setup`, and by environment variables (`ROUTER_ID`, `USDC_ID`, `REFLECTOR_ID`, `BLEND_POOL`). The app reads them from the API.

## The problem

Liquidity to move between local currency and USDC in Latin America is split across three worlds that do not talk to each other:

- **P2P agents** have customers but not enough capital. In Venezuela they are almost the only option: no ramp in the Stellar directory offers a VES cash-in through an API.
- **Ramps** cover some corridors, with prices, limits and directions that change by country.
- **Companies** keep USDC idle in their treasuries.

Every app that wants to offer cash-in and cash-out has to stitch these pieces together on its own, and still covers its users badly.

## What Confluence is

1. **A unified liquidity pool on Stellar.** Treasuries, bonded P2P agents and ramps meet in one place on-chain. Treasuries earn a fee on the liquidity they provide; agents post a bond and can fill orders with pool liquidity (a credit line of up to 2x their bond); ramps are registered as liquidity sources.
2. **One API for any app.** One integration gives an app cash-in and cash-out in VES, COP, CLP and BRL. The first integrator is [Truway](https://truway.xyz), the team that builds Confluence: its users move in and out of USDC without Truway becoming a ramp, and the idle budgets of its treasuries can earn in the pool.
3. **An agent that decides every order.** It compares the Reflector reference rate, cost, risk and time across every source, picks the route, and records it on-chain next to a Trustless Work escrow.

| Side | Who | What they get |
|---|---|---|
| **Treasuries** | Companies and DAOs with idle USDC | A fee on every pool-funded order, with losses covered first by agent bonds |
| **P2P agents** | People and desks who already trade P2P | Order flow, an on-chain record of completed orders, and pool liquidity against a bond |
| **Ramps** | Existing anchors and ramp APIs | Orders routed to them when they are the best option |
| **Apps** | Wallets, fintechs, treasury tools | Cash-in and cash-out in four countries through one API |

Confluence sits under the apps and networks that already exist: P2P marketplaces, cash networks and ramp APIs can plug in as liquidity sources or as clients.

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

| Integration | What it does in Confluence | Where |
|---|---|---|
| **Soroban** (soroban-sdk 29) | Router contract: treasury pool with shares, bonded P2P agents with a credit line, ramp registry, order lifecycle, slashing on default | [`contracts/bridge-router`](contracts/bridge-router/src/lib.rs) |
| **Circle USDC** (Stellar Asset Contract) | Settlement asset for pool, bonds and orders | `deployments.json` |
| **Trustless Work** | Single-release escrow for every P2P order: deploy, fund, mark fiat sent, approve, release | [`agent/src/tw.ts`](agent/src/tw.ts) |
| **Reflector** | Fiat oracle (mainnet) for the VES, COP, CLP and BRL reference rates every route is scored against | [`agent/src/reflector.ts`](agent/src/reflector.ts) |
| **Blend** | Treasury idle allocation: real supply and withdraw on testnet; live USDC supply APR from the mainnet pool | [`agent/src/blend.ts`](agent/src/blend.ts), [`agent/src/yield.ts`](agent/src/yield.ts) |
| **DeFindex** | Reads the mainnet USDC vault as a second yield source (shown only while its strategies are active) | [`agent/src/yield.ts`](agent/src/yield.ts) |
| **Stellar Wallets Kit** v2 | Sign-in and signing with Freighter, xBull, Albedo, Lobstr, Rabet, Hana and more | [`app/src/wallet.ts`](app/src/wallet.ts) |
| **SEP-10 style auth** (SDK `WebAuth`) | Wallet sign-in; per-account API keys, hashed and revocable | [`agent/src/auth.ts`](agent/src/auth.ts) |
| **Stellar RPC and Horizon** | Contract calls, router events for the activity feed, classic payments, trustlines, Friendbot | [`agent/src/chain.ts`](agent/src/chain.ts), [`agent/src/wallet.ts`](agent/src/wallet.ts) |
| **Testnet DEX** | Path payment XLM → USDC so any new account gets test USDC | [`agent/src/wallet.ts`](agent/src/wallet.ts) |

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
| Treasury idle allocation | Real supply in the **Blend** testnet pool `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` from the treasury wallet: [faucet](https://stellar.expert/explorer/testnet/tx/f63927b34ac497dd476d1cbeba2db2446152a8c276ac752be3591c9c7d1e0416), [supply 800](https://stellar.expert/explorer/testnet/tx/27f740e1d7922142b67fc7c9251290c0f5afca5e56db0df3b96c07cd54ddb387), [withdraw 50](https://stellar.expert/explorer/testnet/tx/ad52778ba3fc2a7f25669a883bb5689593eb1145bf0250c1d781d0e74288d764). Blend testnet runs its own test USDC (`GATALT…`), so this position is kept apart from the router's Circle USDC; on mainnet Blend's reserve is Circle USDC, the same asset the router holds. |

### One order, end to end, with a Trustless Work escrow

300 USDC cash-in in Venezuela. The agent holds 50 USDC of its own, so the route is **P2P agent with pool liquidity**. Reference rate from Reflector: 940.48 VES/USD; the user pays 971.52 VES per USDC (3.3 % all-in).

| # | Step | Signed by | Transaction |
|---|---|---|---|
| 1 | Trustless Work escrow created | router | [b418ee7f…](https://stellar.expert/explorer/testnet/tx/b418ee7f64ae008931e81c6c145fab718346adf7f38dfe980f8d45b329ac6f87) |
| 2 | Order #1 recorded, pool advances 300 USDC to the agent | router | [83ad92e5…](https://stellar.expert/explorer/testnet/tx/83ad92e5fb8d3278d25a3e2d4a424102b9c3d52c46d3896a0a0fd210b4082ff1) |
| 3 | Agent funds the escrow | agent | [d78799e6…](https://stellar.expert/explorer/testnet/tx/d78799e65f2d3b2b81c0b2445f3a39732532cb305ce51f40fce008f90ad3a985) |
| 4 | User marks the Pago Movil payment as sent, with its reference | user | [3092dca4…](https://stellar.expert/explorer/testnet/tx/3092dca48d9e01135af58f837d2abade3f4bcc33218bdfa99203666e18035d6e) |
| 5 | Agent confirms the bolivares arrived | agent | [d7a939e4…](https://stellar.expert/explorer/testnet/tx/d7a939e4cd46909496168222f6d7c8dfd57b6c995d715452b49b3c91d1be34d1) |
| 6 | Escrow releases USDC to the user | agent | [9556f636…](https://stellar.expert/explorer/testnet/tx/9556f63667357a8b92d3c693642712240e62d6416121c4847a60dde4632d2882) |
| 7 | Order completed, agent repays the pool plus a 1.5 USDC fee | router + agent | [a8a79381…](https://stellar.expert/explorer/testnet/tx/a8a7938117f55950c7cafdc34cb8127642d25d66c60fdd8f6efbf36a5b558a68) |

Result: the user received 299.10 USDC (300 minus the 0.3 % Trustless Work fee); the pool went from 5,001.5 to 5,003 USDC and the treasury share value from 1.000300 to 1.000600. The bolivares leg is simulated in this demo; everything on Stellar is real testnet activity.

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

Anyone can run the whole thing on testnet with Node 22+. No Stellar CLI, no keys to share.

```bash
cd agent && npm install
npm run setup                       # fresh wallets, Circle testnet USDC, your own router, seeded pool (about 1 min)
npm run quote -- VES onramp 200     # compare every route for one order
npm run demo -- VES onramp 200      # run one order end to end on testnet
npm run blend -- supply 100          # treasury parks idle USDC in Blend testnet (also: status, withdraw 50, faucet)
npm run e2e                         # six flows: pool credit, own funds, two ramps, user-funded cash-out, agent default
npm start                           # HTTP API on :8787 for the app
```

`setup` writes `agent/.env.demo` (testnet secrets, git-ignored). Add `TW_API_KEY=...` to `agent/.env` to use real Trustless Work escrows; without it the escrow step is simulated and labeled as such. The e2e suite passes in both modes.

Web app (second terminal, with the agent running):

```bash
cd app && npm install && npm run dev   # http://localhost:5173
```

The app has three views: **Swap** (cash in or cash out in any corridor; the agent quotes every route live and you sign with Freighter, xBull, Albedo, Lobstr or any wallet in Stellar Wallets Kit, or run it in demo mode with the agent's testnet wallets), **Dashboard** (pool, live Blend and DeFindex yield, the treasury's real Blend testnet position with supply and withdraw, bonded agents, ramps, orders) and **Developers** (the API). English and Spanish.

Contracts:

```bash
cd contracts && cargo test && stellar contract build
```

### API

Sign in with a Stellar wallet, then create named API keys from the Developers view. `POST /orders` and `POST /treasury/*` require the `X-API-Key` header; quotes and reads are public.

| Method | Path | What |
|---|---|---|
| GET | `/quote?corridor=VES&side=onramp&usdc=200` | Every route, scored, with the Reflector reference rate |
| POST | `/orders` | `{ corridor, side, usdc, user?, outcome? }` starts an order; `user` is the wallet that signs its own escrow steps |
| GET | `/orders/:id` | Live steps with transaction links; `pending.xdr` when the user's wallet has to sign |
| POST | `/orders/:id/sign` | `{ signedXdr }` from the user's wallet |
| GET | `/pool` · `/agents` · `/ramps` | Pool accounting, bonded agents, registered ramps |
| POST | `/auth/challenge` | `{ address }`: SEP-10 style challenge for the wallet to sign |
| POST | `/auth/token` | `{ signedXdr }`: verifies both signatures (SDK WebAuth) and opens a dashboard session |
| GET · POST | `/keys` | List or create API keys (session required); a new key is shown once and stored as a SHA-256 hash |
| POST | `/keys/:id/revoke` | Revoke a key |
| GET | `/treasury/blend` | Treasury position in Blend testnet: supplied, wallet, APR, yield per year |
| POST | `/treasury/blend/supply` · `/withdraw` · `/faucet` | `{ usdc }`: real supply or withdraw from the treasury wallet |
| GET | `/yield` | Live USDC yield on Blend and DeFindex (mainnet) and what the idle pool would earn |
| GET | `/wallet/:address` · POST `/wallet/:address/{friendbot,trustline,test-usdc}` · POST `/submit` | Helpers so a testnet wallet can try the app |

## Prior work and traction

- **Truway** (the team behind Confluence) runs treasuries for programs in Colombia and Venezuela on Stellar; Confluence is the cash-in and cash-out layer it needs, open to any app.
- **Latam Caatinga Bounties (Dec 2026):** 3rd place in the ZK bounty (93/100) with Octoul FairPrice, and **Treasury Keeper** for the backend and AI agents bounty ([truway-xyz/treasury-keeper](https://github.com/truway-xyz/treasury-keeper)): an indexer, an exactly-once relayer, governed contract upgrades and agents with on-chain limits, with contract IDs resolved from versioned artifacts instead of code. Confluence follows the same rule and reuses its share accounting and agent patterns.

## Reused and new

Written during the hackathon: the router contract, the routing agent and the app. Adapted from earlier Truway work: the share accounting of Truway's `reserve-vault` (SEP-56) and patterns from the Treasury Keeper agent runtime.

## What is live and what is simulated

Live on Stellar: the router contract and every order step, Trustless Work escrows, Reflector rates (mainnet), Blend supply and withdraw (testnet), wallet sign-in and signing. Simulated in this demo: the off-chain fiat legs (Pago Móvil, Bre-B, Pix, ramp payouts) and ramp fees marked as estimates in `agent/src/market.ts`; ramps are not integrated yet.

## Team

- **Emanuel Benavides** ([@emanuelbenavile](https://github.com/emanuelbenavile)): router contract, routing agent, integrations, app.
- **Jairo Amaya** ([@jairoamayac](https://github.com/jairoamayac)): brand mark, visual design and the immersive interface.

## License

Apache-2.0
