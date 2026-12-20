import { referenceRate } from "../reflector.ts";
for (const c of ["VES", "COP", "CLP", "BRL"] as const) {
  const r = await referenceRate(c);
  console.log(c, r.fiatPerUsd.toFixed(2), new Date(r.timestamp * 1000).toISOString());
}
