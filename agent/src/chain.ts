import { Keypair, contract, Horizon } from "@stellar/stellar-sdk";
import { ROUTER_ID, TESTNET, USDC, signerFor, type Corridor } from "./config.ts";

const { Client, basicNodeSigner } = contract;
const UNIT = 10 ** USDC.decimals;

export const toUnits = (usdc: number) => BigInt(Math.round(usdc * UNIT));
export const fromUnits = (v: bigint | number) => Number(v) / UNIT;

const clients = new Map<string, contract.Client>();

/** A router client whose invoker (fee payer and first signer) is `kp`. */
async function routerAs(kp: Keypair | null): Promise<any> {
  const key = kp?.publicKey() ?? "read";
  const hit = clients.get(key);
  if (hit) return hit;
  const c = await Client.from({
    contractId: ROUTER_ID,
    rpcUrl: TESTNET.rpcUrl,
    networkPassphrase: TESTNET.passphrase,
    ...(kp ? { publicKey: kp.publicKey(), ...basicNodeSigner(kp, TESTNET.passphrase) } : {}),
  });
  clients.set(key, c);
  return c;
}

export type Sent = { hash: string; result: unknown };

/** Signs every extra auth entry the call needs (e.g. the agent on repay), then submits. */
async function send(tx: any): Promise<Sent> {
  const needed: string[] = tx.needsNonInvokerSigningBy();
  for (const address of needed) {
    const kp = signerFor(address);
    if (!kp) throw new Error(`no demo signer for ${address}`);
    await tx.signAuthEntries({
      address,
      signAuthEntry: basicNodeSigner(kp, TESTNET.passphrase).signAuthEntry,
    });
  }
  const sent = await tx.signAndSend();
  const hash = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "";
  const r = sent.result;
  return { hash, result: r && typeof r === "object" && "unwrap" in r ? r.unwrap() : r };
}

const read = async (method: string, args: Record<string, unknown> = {}) => {
  const c = await routerAs(null);
  const tx = await c[method](args);
  const r = tx.result;
  return r && typeof r === "object" && "unwrap" in r ? r.unwrap() : r;
};

// ------------------------------------------------------------------ reads

export async function poolState() {
  const [total, supply, liquidity, outstanding] = (await Promise.all([
    read("total_assets"),
    read("total_supply"),
    read("liquidity"),
    read("outstanding"),
  ])) as bigint[];
  const t = fromUnits(total);
  const s = fromUnits(supply);
  return {
    totalAssets: t,
    liquidity: fromUnits(liquidity),
    outstanding: fromUnits(outstanding),
    shareValue: s ? t / s : 1,
    feesEarned: t - s, // shares were minted 1:1 at the first deposit
  };
}

export type OnchainAgent = {
  address: string;
  bond: number;
  creditUsed: number;
  creditAvailable: number;
  corridors: string[];
  completed: number;
  defaulted: number;
};

export async function agentState(address: string): Promise<OnchainAgent | null> {
  try {
    const a: any = await read("agent", { agent: address });
    const avail = (await read("credit_available", { agent: address })) as bigint;
    return {
      address,
      bond: fromUnits(a.bond),
      creditUsed: fromUnits(a.credit_used),
      creditAvailable: fromUnits(avail),
      corridors: a.corridors,
      completed: a.completed,
      defaulted: a.defaulted,
    };
  } catch {
    return null;
  }
}

export async function rampState(id: string): Promise<{ corridors: string[]; active: boolean } | null> {
  try {
    return (await read("ramp", { id })) as any;
  } catch {
    return null;
  }
}

export async function orderState(id: number) {
  return read("order", { id: BigInt(id) });
}

export async function orderCount(): Promise<number> {
  return Number(await read("order_count"));
}

const horizon = new Horizon.Server(TESTNET.horizonUrl);
export async function usdcBalance(address: string): Promise<number> {
  const acc = await horizon.loadAccount(address);
  const line = acc.balances.find(
    (b: any) => b.asset_code === USDC.code && b.asset_issuer === USDC.issuer,
  ) as any;
  return line ? Number(line.balance) : 0;
}

// ----------------------------------------------------------------- writes

export type SourceArg =
  | { kind: "P2p"; agent: string }
  | { kind: "P2pPool"; agent: string }
  | { kind: "Ramp"; ramp: string };

function sourceVal(s: SourceArg) {
  if (s.kind === "Ramp") return { tag: "Ramp", values: [s.ramp] };
  return { tag: s.kind, values: [s.agent] };
}

export async function openOrder(
  router: Keypair,
  o: {
    user: string;
    corridor: Corridor;
    side: "onramp" | "offramp";
    usdc: number;
    fiat: number;
    refRate: number;
    source: SourceArg;
    escrow: string;
  },
): Promise<Sent & { id: number }> {
  const c = await routerAs(router);
  const tx = await c.open_order({
    user: o.user,
    corridor: o.corridor,
    side: { tag: o.side === "onramp" ? "OnRamp" : "OffRamp", values: undefined },
    usdc_amount: toUnits(o.usdc),
    fiat: BigInt(Math.round(o.fiat * 100)),
    ref_rate: BigInt(Math.round(o.refRate * 1e14)),
    source: sourceVal(o.source),
    escrow: o.escrow,
  });
  const sent = await send(tx);
  return { ...sent, id: Number(sent.result) };
}

export async function completeOrder(router: Keypair, id: number): Promise<Sent> {
  const c = await routerAs(router);
  return send(await c.complete_order({ id: BigInt(id) }));
}

export async function defaultOrder(router: Keypair, id: number): Promise<Sent> {
  const c = await routerAs(router);
  return send(await c.default_order({ id: BigInt(id) }));
}

export async function addBond(agent: Keypair, usdc: number): Promise<Sent> {
  const c = await routerAs(agent);
  return send(await c.add_bond({ agent: agent.publicKey(), amount: toUnits(usdc) }));
}
