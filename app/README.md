# app

Web app for Truway Bridge. One product for four corridors: the user picks a currency, never a country screen.

## Screens

1. **Exchange** (home)
   - Amount, currency selector (VES, COP, CLP, BRL) and direction (get USDC / cash out USDC).
   - Calls `GET /quote` and shows the chosen route plus the alternatives the agent compared (P2P agent, P2P agent with pool credit, ramp), each with rate, fee, estimated time and why it won or lost.
   - Reference rate from Reflector next to the quote ("market rate").
   - Button "Confirm" → `POST /orders`.
2. **Order in progress**
   - Payment instructions for the fiat leg (Pago Movil, Bre-B, Pix or bank transfer, depending on the corridor and route).
   - Escrow status (Trustless Work) and the on-chain order id with a link to stellar.expert.
   - "I paid" / "I received" buttons → `POST /orders/:id/complete`.
3. **P2P agents**
   - Bond, corridors, credit available, completed and defaulted orders.
4. **Treasuries**
   - Deposit, share value, fee income, and exposure: USDC lent out vs agent bonds that cover it.

## Agent API (from `agent/`, default `http://localhost:8787`)

| Method | Path | Returns |
|---|---|---|
| GET | `/quote?corridor=VES&side=onramp&usdc=100` | `{ reference, routes: [{ kind, provider, rate, fee, eta, score, reason }], best }` |
| POST | `/orders` | body `{ corridor, side, usdc, user }` → `{ id, route, escrow, tx }` |
| POST | `/orders/:id/complete` | `{ id, status, fee, tx }` |
| GET | `/orders` | recent orders with status |
| GET | `/pool` | `{ totalAssets, liquidity, outstanding, bonds, shareValue, feesEarned }` |
| GET | `/agents` | registered P2P agents with bond, corridors and credit |

`side` is `onramp` (fiat in, USDC out) or `offramp` (USDC in, fiat out).

## Design notes

- Warm and calm palette, no saturated colors. Accent `#2F9BFF` used sparingly.
- One flow for every corridor. Currency changes copy and payment rails, not the layout.
