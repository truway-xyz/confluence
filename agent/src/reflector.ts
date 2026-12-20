import {
  Account,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { REFLECTOR, type Corridor } from "./config.ts";

const server = new rpc.Server(REFLECTOR.rpcUrl);
const oracle = new Contract(REFLECTOR.fxOracle);
// Simulation needs a source but never submits; a throwaway account is enough.
const reader = new Account(Keypair.random().publicKey(), "0");

async function read(method: string, ...args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(reader, { fee: "100", networkPassphrase: REFLECTOR.passphrase })
    .addOperation(oracle.call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error(`Reflector ${method} failed: ${"error" in sim ? sim.error : "no result"}`);
  }
  return scValToNative(sim.result.retval);
}

export type Reference = {
  corridor: Corridor;
  /** Fiat units per 1 USD. */
  fiatPerUsd: number;
  /** Reflector timestamp (unix seconds). */
  timestamp: number;
  source: string;
};

const cache = new Map<Corridor, { at: number; ref: Reference }>();

/** Reference rate from Reflector's fiat oracle (base USD). Cached for 60 s. */
export async function referenceRate(corridor: Corridor): Promise<Reference> {
  const hit = cache.get(corridor);
  if (hit && Date.now() - hit.at < 60_000) return hit.ref;
  const asset = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("Other"),
    nativeToScVal(corridor, { type: "symbol" }),
  ]);
  const [data, decimals] = await Promise.all([read("lastprice", asset), read("decimals")]);
  if (!data) throw new Error(`Reflector has no price for ${corridor}`);
  const usdPerUnit = Number(data.price) / 10 ** Number(decimals);
  const ref: Reference = {
    corridor,
    fiatPerUsd: 1 / usdPerUnit,
    timestamp: Number(data.timestamp),
    source: `Reflector FX oracle ${REFLECTOR.fxOracle.slice(0, 6)}… (Stellar mainnet)`,
  };
  cache.set(corridor, { at: Date.now(), ref });
  return ref;
}
