/**
 * End-to-end suite against Stellar testnet. Runs every flow and checks routes,
 * statuses and pool accounting. Usage: npm run e2e  (after npm run setup)
 */
import { WALLETS, type Corridor } from "./config.ts";
import type { Side } from "./market.ts";
import { runs, startOrder, type OrderRun, type RouteKind } from "./router.ts";
import * as chain from "./chain.ts";
import { twEnabled } from "./tw.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failures = 0;

function check(name: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

async function run(corridor: Corridor, side: Side, usdc: number, outcome: "complete" | "default" = "complete"): Promise<OrderRun> {
  const r = await startOrder(corridor, side, usdc, { outcome });
  while (["running", "awaiting_signature"].includes(runs.get(r.id)!.status)) await sleep(500);
  return runs.get(r.id)!;
}

type Case = {
  name: string;
  corridor: Corridor;
  side: Side;
  usdc: number;
  outcome?: "complete" | "default";
  expectKind: RouteKind;
  expectStatus: OrderRun["status"];
};

const cases: Case[] = [
  { name: "VES cash-in larger than the agent's own USDC → agent + pool liquidity", corridor: "VES", side: "onramp", usdc: 120, expectKind: "p2p_pool", expectStatus: "completed" },
  { name: "VES small cash-in → agent with its own USDC", corridor: "VES", side: "onramp", usdc: 30, expectKind: "p2p", expectStatus: "completed" },
  { name: "COP cash-out → existing ramp (Bitso, lowest published fee)", corridor: "COP", side: "offramp", usdc: 100, expectKind: "ramp", expectStatus: "completed" },
  { name: "BRL cash-out → P2P agent, user funds the escrow", corridor: "BRL", side: "offramp", usdc: 60, expectKind: "p2p", expectStatus: "completed" },
  { name: "CLP cash-in → existing ramp (CLPX)", corridor: "CLP", side: "onramp", usdc: 80, expectKind: "ramp", expectStatus: "completed" },
  { name: "VES pool-funded order where the agent defaults → bond slashed", corridor: "VES", side: "onramp", usdc: 200, outcome: "default", expectKind: "p2p_pool", expectStatus: "defaulted" },
];

console.log(`Truway Bridge e2e on testnet · escrow: ${twEnabled() ? "Trustless Work" : "simulated (no TW_API_KEY)"}\n`);

// Make the suite repeatable: a previous default may have slashed an agent's bond.
for (const c of ["VES", "COP", "CLP", "BRL"] as Corridor[]) {
  const kp = WALLETS.agents[c]!;
  const a = await chain.agentState(kp.publicKey());
  if (a && a.bond < 150) {
    await chain.addBond(kp, 150 - a.bond);
    console.log(`  topped up ${c} agent bond to 150 USDC`);
  }
}

for (const c of cases) {
  console.log(`▶ ${c.name}`);
  const poolBefore = await chain.poolState();
  const agentKp = WALLETS.agents[c.corridor]!;
  const agentBefore = await chain.agentState(agentKp.publicKey());
  const r = await run(c.corridor, c.side, c.usdc, c.outcome);
  check("route", r.route.kind === c.expectKind, `${r.route.kind} via ${r.route.providerName}`);
  check("status", r.status === c.expectStatus, r.error ?? r.status);
  if (r.onchainId !== undefined) {
    const o: any = await chain.orderState(r.onchainId);
    check("on-chain order status", o.status.tag === (c.expectStatus === "completed" ? "Completed" : "Defaulted"), o.status.tag);
  }
  const poolAfter = await chain.poolState();
  const agentAfter = await chain.agentState(agentKp.publicKey());
  if (c.expectKind === "p2p_pool" && c.expectStatus === "completed") {
    const fee = Math.round(c.usdc * 0.005 * 1e7) / 1e7;
    check("pool earned the 0.5 % fee", Math.abs(poolAfter.totalAssets - poolBefore.totalAssets - fee) < 1e-6, `+${(poolAfter.totalAssets - poolBefore.totalAssets).toFixed(4)} USDC`);
    check("nothing left outstanding", poolAfter.outstanding === poolBefore.outstanding);
  }
  if (c.expectStatus === "defaulted" && agentBefore && agentAfter) {
    const slashed = Math.min(agentBefore.bond, c.usdc);
    check("bond slashed first", Math.abs(agentBefore.bond - agentAfter.bond - slashed) < 1e-6, `bond ${agentBefore.bond} → ${agentAfter.bond}`);
    const loss = c.usdc - slashed;
    check("pool absorbed only what the bond could not cover", Math.abs(poolBefore.totalAssets - poolAfter.totalAssets - loss) < 1e-6, `loss ${loss} USDC`);
    check("agent default recorded", agentAfter.defaulted === agentBefore.defaulted + 1);
  }
  for (const s of r.steps.filter((s) => s.link)) console.log(`    ${s.step}: ${s.link}`);
  console.log("");
}

console.log(failures ? `✗ ${failures} check(s) failed` : "✓ all flows passed");
process.exit(failures ? 1 : 0);
