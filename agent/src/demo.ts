/**
 * End-to-end demo on testnet: quotes and runs one order per scenario, printing
 * every transaction. Usage: npm run demo -- [VES onramp 300]
 */
import { CORRIDORS, type Corridor } from "./config.ts";
import type { Side } from "./market.ts";
import { runs, startOrder } from "./router.ts";
import * as chain from "./chain.ts";

const args = process.argv.slice(2);
const scenarios: [Corridor, Side, number][] = args.length
  ? [[args[0].toUpperCase() as Corridor, (args[1] ?? "onramp") as Side, Number(args[2] ?? 100)]]
  : [["VES", "onramp", 300]];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const before = await chain.poolState();
console.log(`pool before: ${before.totalAssets} USDC, share value ${before.shareValue.toFixed(6)}`);

for (const [corridor, side, usdc] of scenarios) {
  if (!CORRIDORS.includes(corridor)) throw new Error(`unknown corridor ${corridor}`);
  const run = await startOrder(corridor, side, usdc);
  console.log(`\n▶ ${usdc} USDC ${side} ${corridor} · order ${run.id} · escrow ${run.escrowMode}`);
  let shown = 0;
  while (runs.get(run.id)!.status === "running" || shown < run.steps.length) {
    for (; shown < run.steps.length; shown++) {
      const s = run.steps[shown];
      console.log(`  • ${s.step}${s.note ? ` · ${s.note}` : ""}${s.link ? `\n    ${s.link}` : ""}`);
    }
    if (run.status !== "running") break;
    await sleep(500);
  }
  console.log(`  status: ${run.status}${run.error ? ` (${run.error})` : ""}`);
}

const after = await chain.poolState();
console.log(`\npool after: ${after.totalAssets} USDC, share value ${after.shareValue.toFixed(6)}, fees earned ${after.feesEarned.toFixed(4)} USDC`);
