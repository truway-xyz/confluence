import { randomUUID } from "node:crypto";
import { TESTNET, WALLETS, type Corridor } from "./config.ts";
import { AGENTS, POOL_FEE_PCT, RAMPS, TW_FEE_PCT, rampServes, type Origin, type Side } from "./market.ts";
import { referenceRate, type Reference } from "./reflector.ts";
import * as chain from "./chain.ts";
import * as tw from "./tw.ts";
import { keypairSigner, type Signer } from "./tw.ts";

export type RouteKind = "p2p" | "p2p_pool" | "ramp";

export type Route = {
  kind: RouteKind;
  provider: string;
  providerName: string;
  available: boolean;
  /** Fiat per USDC the user gets (offramp) or pays (onramp). */
  rate: number;
  fiat: number;
  costPct: number;
  riskPct: number;
  etaMin: number;
  score: number;
  rails: string;
  origin: Origin;
  reason: string;
  /** Machine-readable reason so apps can localize it. */
  why: { code: string; [k: string]: string | number };
};

export type Quote = {
  corridor: Corridor;
  side: Side;
  usdc: number;
  reference: Reference;
  routes: Route[];
  best: Route | null;
};

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function priced(ref: Reference, side: Side, usdc: number, costPct: number) {
  const rate = side === "onramp" ? ref.fiatPerUsd * (1 + costPct / 100) : ref.fiatPerUsd * (1 - costPct / 100);
  return { rate: round(rate, 4), fiat: round(rate * usdc, 2) };
}

/** Compares every source for one order and ranks them. Lower score wins. */
export async function quote(corridor: Corridor, side: Side, usdc: number): Promise<Quote> {
  const ref = await referenceRate(corridor);
  const routes: Route[] = [];
  const profile = AGENTS[corridor];
  const agentKp = WALLETS.agents[corridor];
  const [agent, pool] = await Promise.all([
    agentKp ? chain.agentState(agentKp.publicKey()) : null,
    chain.poolState(),
  ]);

  if (agent && agentKp) {
    const history = agent.completed + agent.defaulted;
    const riskPct = round((agent.defaulted / (history + 1)) * 2, 3);
    const base = {
      provider: agent.address,
      providerName: `${profile.name} (${profile.city})`,
      riskPct,
      etaMin: profile.etaMin,
      rails: profile.rails,
      origin: "simulated" as Origin,
    };
    // Agent with its own USDC.
    const ownOk = side === "offramp" || profile.inventoryUsdc >= usdc;
    const ownCost = profile.spreadPct + TW_FEE_PCT;
    routes.push({
      ...base,
      kind: "p2p",
      available: ownOk,
      ...priced(ref, side, usdc, ownCost),
      costPct: round(ownCost, 3),
      score: 0,
      why: ownOk
        ? { code: "p2p_ok", completed: agent.completed, defaulted: agent.defaulted }
        : { code: "p2p_inventory", inventory: profile.inventoryUsdc, usdc },
      reason: ownOk
        ? `Bonded P2P agent, ${agent.completed} orders completed, ${agent.defaulted} defaults.`
        : `Agent holds ${profile.inventoryUsdc} USDC of its own, less than ${usdc}.`,
    });
    // Same agent, filled with pool credit (on-ramp only).
    if (side === "onramp") {
      const poolOk = agent.creditAvailable >= usdc && pool.liquidity >= usdc;
      const poolCost = profile.spreadPct + POOL_FEE_PCT + TW_FEE_PCT;
      routes.push({
        ...base,
        kind: "p2p_pool",
        available: poolOk,
        ...priced(ref, side, usdc, poolCost),
        costPct: round(poolCost, 3),
        score: 0,
        why: poolOk
          ? { code: "pool_ok", credit: round(agent.creditAvailable), bond: round(agent.bond), fee: POOL_FEE_PCT }
          : { code: "pool_short", credit: round(agent.creditAvailable), liquidity: round(pool.liquidity), usdc },
        reason: poolOk
          ? `Agent fills with treasury pool credit (${round(agent.creditAvailable)} USDC available against a ${round(agent.bond)} USDC bond). The pool earns ${POOL_FEE_PCT} %.`
          : `Agent credit ${round(agent.creditAvailable)} USDC or pool liquidity ${round(pool.liquidity)} USDC is below ${usdc}.`,
      });
    }
  }

  const ramps = await Promise.all(RAMPS.map(async (r) => ({ r, on: await chain.rampState(r.id) })));
  for (const { r, on } of ramps) {
    if (!r.corridors.includes(corridor)) continue;
    const serves = rampServes(r, corridor, side);
    const active = !!on?.active && on.corridors.includes(corridor);
    const cost = r.feePct + (r.fixedUsd / usdc) * 100;
    routes.push({
      kind: "ramp",
      provider: r.id,
      providerName: r.name,
      available: serves && active,
      ...priced(ref, side, usdc, cost),
      costPct: round(cost, 3),
      riskPct: 0,
      etaMin: r.etaMin,
      score: 0,
      rails: r.rails[corridor] ?? "",
      origin: r.origin,
      why: !active ? { code: "ramp_inactive" } : !serves ? { code: "ramp_side", name: r.name, corridor } : { code: "ramp_note", note: r.note },
      reason: !active
        ? "Ramp not active in the router registry."
        : !serves
          ? `${r.name} does not serve ${side === "onramp" ? "cash in" : "cash out"} in ${corridor}. ${r.note}`
          : r.note,
    });
  }

  for (const rt of routes) {
    // Cost dominates; risk and time break ties (0.2 % per hour of waiting).
    rt.score = round(rt.costPct + rt.riskPct + rt.etaMin * (0.2 / 60), 4);
  }
  routes.sort((a, b) => Number(b.available) - Number(a.available) || a.score - b.score);
  const best = routes.find((r) => r.available) ?? null;
  return { corridor, side, usdc, reference: ref, routes, best };
}

// -------------------------------------------------------------- execution

export type Step = { at: string; step: string; hash?: string; link?: string; note?: string };

export type OrderRun = {
  id: string;
  onchainId?: number;
  corridor: Corridor;
  side: Side;
  usdc: number;
  user: string;
  route: Route;
  reference: Reference;
  escrow?: string;
  escrowMode: "trustless-work" | "simulated" | "ramp";
  wallet: "demo" | "external";
  outcome: "complete" | "default";
  status: "running" | "awaiting_signature" | "completed" | "defaulted" | "failed";
  pending?: { label: string; xdr: string };
  fee?: number;
  steps: Step[];
  error?: string;
  createdAt: string;
};

export const runs = new Map<string, OrderRun>();
const waiting = new Map<string, (signedXdr: string) => void>();

/** The user's wallet signs in the app: the order waits until the signed XDR comes back. */
function externalSigner(run: OrderRun): Signer {
  return {
    address: run.user,
    sign: (xdrToSign, label) =>
      new Promise<string>((resolve) => {
        run.pending = { label, xdr: xdrToSign };
        run.status = "awaiting_signature";
        log(run, `waiting for the user's wallet: ${label}`);
        waiting.set(run.id, (signed) => {
          run.pending = undefined;
          run.status = "running";
          resolve(signed);
        });
      }),
  };
}

export function submitSignature(id: string, signedXdr: string) {
  const resolve = waiting.get(id);
  if (!resolve) throw new Error("this order is not waiting for a signature");
  waiting.delete(id);
  resolve(signedXdr);
}

function log(run: OrderRun, step: string, hash?: string, note?: string) {
  run.steps.push({
    at: new Date().toISOString(),
    step,
    hash,
    link: hash ? `${TESTNET.explorer}/tx/${hash}` : undefined,
    note,
  });
}

const EVIDENCE: Record<Corridor, string> = {
  VES: "Pago Móvil ref 0102-",
  COP: "Bre-B ref ",
  CLP: "Transferencia ref ",
  BRL: "Pix E2E ",
};

/** Starts an order on the best route and runs it to completion in the background. */
export async function startOrder(
  corridor: Corridor,
  side: Side,
  usdc: number,
  opts: { user?: string; outcome?: "complete" | "default" } = {},
): Promise<OrderRun> {
  const q = await quote(corridor, side, usdc);
  if (!q.best) throw new Error(`No route available for ${usdc} USDC ${side} in ${corridor}`);
  if (!WALLETS.router || !WALLETS.user) throw new Error("Demo wallets missing: run npm run setup");
  const user = opts.user ?? WALLETS.user.publicKey();
  const outcome = opts.outcome ?? "complete";
  if (outcome === "default" && q.best.kind !== "p2p_pool") throw new Error("Only pool-funded orders can default");
  const run: OrderRun = {
    id: randomUUID().slice(0, 8),
    corridor,
    side,
    usdc,
    user,
    route: q.best,
    reference: q.reference,
    escrowMode: q.best.kind === "ramp" ? "ramp" : tw.twEnabled() ? "trustless-work" : "simulated",
    wallet: user === WALLETS.user.publicKey() ? "demo" : "external",
    outcome,
    status: "running",
    steps: [],
    createdAt: new Date().toISOString(),
  };
  runs.set(run.id, run);
  log(
    run,
    `route chosen: ${q.best.kind} via ${q.best.providerName}`,
    undefined,
    `${q.best.rate} ${corridor}/USDC vs Reflector ${round(q.reference.fiatPerUsd, 2)} (cost ${q.best.costPct} %)`,
  );
  execute(run).catch((e) => {
    run.status = "failed";
    run.error = e instanceof Error ? e.message : String(e);
    log(run, "failed", undefined, run.error);
  });
  return run;
}

async function execute(run: OrderRun) {
  const router = WALLETS.router!;
  const user: Signer = run.wallet === "demo" ? keypairSigner(WALLETS.user!) : externalSigner(run);
  const r = run.route;
  const base = {
    user: run.user,
    corridor: run.corridor,
    side: run.side,
    usdc: run.usdc,
    fiat: r.fiat,
    refRate: 1 / run.reference.fiatPerUsd,
  };

  if (r.kind === "ramp") {
    run.escrow = `ramp:${r.provider}:${run.id}`;
    const o = await chain.openOrder(router, { ...base, source: { kind: "Ramp", ramp: r.provider }, escrow: run.escrow });
    run.onchainId = o.id;
    log(run, `order #${o.id} recorded on the router`, o.hash);
    log(run, `${r.providerName} settles the fiat leg (simulated in this demo)`);
    const c = await chain.completeOrder(router, o.id);
    log(run, "order completed", c.hash);
    run.status = "completed";
    return;
  }

  const agentKp = WALLETS.agents[run.corridor]!;
  const agent = keypairSigner(agentKp);
  const payer = run.side === "onramp" ? agent : user;
  const payee = run.side === "onramp" ? user : agent;
  const source: chain.SourceArg =
    r.kind === "p2p_pool" ? { kind: "P2pPool", agent: agentKp.publicKey() } : { kind: "P2p", agent: agentKp.publicKey() };

  if (run.escrowMode === "trustless-work") {
    const d = await tw.deployEscrow({
      router,
      payer: payer.address,
      payee: payee.address,
      amount: run.usdc,
      engagementId: `truway-bridge-${run.id}`,
      title: `Confluence ${run.side} ${run.usdc} USDC ${run.corridor}`,
      description: `${r.providerName} via ${r.kind}, ${r.fiat} ${run.corridor}`,
    });
    run.escrow = d.contractId;
    for (const s of d.steps) log(run, `Trustless Work: ${s.step}`, s.hash);
  } else {
    run.escrow = `simulated:${run.id}`;
    log(run, "escrow simulated (no Trustless Work API key)");
  }

  const o = await chain.openOrder(router, { ...base, source, escrow: run.escrow });
  run.onchainId = o.id;
  log(
    run,
    r.kind === "p2p_pool"
      ? `order #${o.id} recorded; pool advanced ${run.usdc} USDC to the agent`
      : `order #${o.id} recorded on the router`,
    o.hash,
  );

  const evidence = `${EVIDENCE[run.corridor]}${Date.now().toString().slice(-6)}`;
  if (run.escrowMode === "trustless-work") {
    log(run, "Trustless Work: escrow funded", (await tw.fundEscrow(run.escrow, payer, run.usdc)).hash);
    log(run, `Trustless Work: fiat sent, evidence "${evidence}"`, (await tw.markFiatSent(run.escrow, payee, evidence)).hash);
    for (const s of await tw.approveAndRelease(run.escrow, payer)) log(run, `Trustless Work: ${s.step}`, s.hash);
  } else {
    log(run, `fiat sent, evidence "${evidence}" (simulated)`);
  }

  if (run.outcome === "default") {
    const d = await chain.defaultOrder(router, o.id);
    const loss = chain.fromUnits(d.result as bigint);
    log(run, `agent did not repay: bond slashed to cover the pool, pool loss ${loss} USDC`, d.hash);
    run.status = "defaulted";
    return;
  }
  const c = await chain.completeOrder(router, o.id);
  run.fee = r.kind === "p2p_pool" ? Number(chain.fromUnits(c.result as bigint)) : 0;
  log(
    run,
    r.kind === "p2p_pool" ? `order completed; agent repaid the pool plus ${run.fee} USDC fee` : "order completed",
    c.hash,
  );
  run.status = "completed";
}
