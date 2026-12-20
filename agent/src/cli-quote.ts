import { quote } from "./router.ts";
import type { Corridor } from "./config.ts";
import type { Side } from "./market.ts";

const [corridor = "VES", side = "onramp", usdc = "100"] = process.argv.slice(2);
const q = await quote(corridor.toUpperCase() as Corridor, side as Side, Number(usdc));
console.log(`\n${q.usdc} USDC ${q.side} in ${q.corridor} · Reflector ${q.reference.fiatPerUsd.toFixed(2)} ${q.corridor}/USD`);
for (const r of q.routes) {
  console.log(
    `${r === q.best ? "→" : " "} ${r.available ? "✓" : "✗"} ${r.kind.padEnd(8)} ${r.providerName.padEnd(20)} rate ${String(r.rate).padEnd(10)} cost ${String(r.costPct).padEnd(6)}% score ${String(r.score).padEnd(7)} ${r.origin}`,
  );
  if (!r.available) console.log(`              ${r.reason}`);
}
