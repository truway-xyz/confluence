# Confluence app

React + Vite front for the Confluence routing agent. It talks only to the agent API (`VITE_API_URL`, default `http://localhost:8787`).

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # typecheck + production bundle in dist/
```

## Views

| View | What it shows |
|---|---|
| **Swap** | Cash in or cash out in VES, COP, CLP or BRL from one screen. Live quote from the agent: Reflector reference rate, all-in rate, the winning route and every route it compared (P2P agent, pool credit, ramps). Confirm runs the order on testnet and shows each step with explorer links. |
| **Dashboard** | Pool assets, liquidity, outstanding credit, fees earned, share value, bond coverage. Live supply APR from Blend and DeFindex on mainnet. Bonded agents with credit and corridors. Ramps. Recent orders. |
| **Developers** | curl examples and the endpoint list. |

## Wallets

Stellar Wallets Kit v2 (Freighter, xBull, Albedo, Lobstr, Rabet, Hana and more). With a wallet, every Trustless Work and router transaction where you are the payer is signed by you: the agent pauses at `awaiting_signature` and the app asks your wallet. Without a wallet, **demo mode** uses the agent's testnet wallets so anyone can watch a full order.

The app helps a new testnet account get ready: Friendbot XLM, the USDC trustline and test USDC from the testnet DEX, each signed by your wallet.

English and Spanish with the toggle in the header.
