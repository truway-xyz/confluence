import type { Corridor } from "./config.ts";

/**
 * Market assumptions for the demo. Every number here is labeled by origin:
 * - "published": the provider publishes it (source in `note`).
 * - "estimate": the provider does not publish it; we use a conservative guess.
 * - "simulated": demo P2P quotes, standing in for live agent quotes.
 * Ramp coverage comes from Truway's corridor review of Stellar ramps (17 Dec 2026).
 */

export type Side = "onramp" | "offramp";
export type Origin = "published" | "estimate" | "simulated";

export type RampProfile = {
  id: string;
  name: string;
  corridors: Corridor[];
  sides: Side[];
  feePct: number;
  fixedUsd: number;
  etaMin: number;
  rails: Partial<Record<Corridor, string>>;
  origin: Origin;
  note: string;
};

export const RAMPS: RampProfile[] = [
  {
    id: "bitso",
    name: "Bitso",
    corridors: ["COP"],
    sides: ["onramp", "offramp"],
    feePct: 0.65,
    fixedUsd: 0.08,
    etaMin: 45,
    rails: { COP: "bank transfer" },
    origin: "published",
    note: "0.65 % taker, COP deposit and withdrawal free, USDC withdrawal on Stellar USD 0.08. Manual exchange account.",
  },
  {
    id: "blindpay",
    name: "BlindPay",
    corridors: ["COP"],
    sides: ["onramp", "offramp"],
    feePct: 1.0,
    fixedUsd: 0,
    etaMin: 60,
    rails: { COP: "PSE / Bre-B" },
    origin: "estimate",
    note: "Per-operation fee not published; plans from USD 399/month. Does not serve Venezuela.",
  },
  {
    id: "abroad",
    name: "Abroad",
    corridors: ["COP", "BRL"],
    sides: ["offramp", "onramp"],
    feePct: 1.0,
    fixedUsd: 0,
    etaMin: 10,
    rails: { COP: "Bre-B (cash out only)", BRL: "Pix" },
    origin: "estimate",
    note: "Fees not published. Colombia: cash out only via Bre-B, up to COP 5,000,000 per operation. Brazil: Pix.",
  },
  {
    id: "clpx",
    name: "CLPX",
    corridors: ["CLP"],
    sides: ["onramp", "offramp"],
    feePct: 1.0,
    fixedUsd: 0,
    etaMin: 30,
    rails: { CLP: "bank transfer" },
    origin: "estimate",
    note: "Listed as on/off-ramp for Chile in the Stellar partner directory; fees not published.",
  },
  {
    id: "moneygram",
    name: "MoneyGram",
    corridors: ["VES", "COP"],
    sides: ["offramp"],
    feePct: 3.0,
    fixedUsd: 0,
    etaMin: 120,
    rails: { VES: "cash pickup", COP: "cash pickup" },
    origin: "estimate",
    note: "Colombia and Venezuela: cash withdrawal only. Fees not published.",
  },
];

/** Per-side quirks: Abroad only cashes out in Colombia. */
export function rampServes(r: RampProfile, corridor: Corridor, side: Side): boolean {
  if (!r.corridors.includes(corridor) || !r.sides.includes(side)) return false;
  if (r.id === "abroad" && corridor === "COP" && side === "onramp") return false;
  return true;
}

export type AgentProfile = {
  name: string;
  city: string;
  /** Spread over the Reflector reference, in percent. */
  spreadPct: number;
  /** USDC the agent can fill with its own money, per order. */
  inventoryUsdc: number;
  etaMin: number;
  rails: string;
};

/** Simulated quotes of the four bonded demo agents, one per corridor. */
export const AGENTS: Record<Corridor, AgentProfile> = {
  VES: { name: "Agent VE-01", city: "Caracas", spreadPct: 2.5, inventoryUsdc: 50, etaMin: 15, rails: "Pago Móvil" },
  COP: { name: "Agent CO-01", city: "Bogotá", spreadPct: 0.9, inventoryUsdc: 150, etaMin: 10, rails: "Bre-B / Nequi" },
  CLP: { name: "Agent CL-01", city: "Santiago", spreadPct: 0.8, inventoryUsdc: 120, etaMin: 15, rails: "bank transfer" },
  BRL: { name: "Agent BR-01", city: "São Paulo", spreadPct: 0.6, inventoryUsdc: 200, etaMin: 5, rails: "Pix" },
};

export const POOL_FEE_PCT = 0.5; // must match fee_bps = 50 in the router
export const TW_FEE_PCT = 0.3; // Trustless Work protocol fee on release
