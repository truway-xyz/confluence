import { Account, Address, Contract, Keypair, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { REFLECTOR } from "./config.ts";

/**
 * Live yield for idle pool liquidity, read from Stellar mainnet (free simulations).
 * Nothing is deposited: the pool runs on testnet, where Blend uses a different USDC
 * than the one Trustless Work accepts. This shows what idle USDC would earn today.
 */

const server = new rpc.Server(REFLECTOR.rpcUrl);
const reader = new Account(Keypair.random().publicKey(), "0");

export const MAINNET = {
  usdc: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
  blendBackstop: "CCS4AZ5ORM6VLLPJTJUFRNXWBMHOO3L5WHHRPL2ZMILE35ZDMQFHOQMJ",
  defindexVault: "CA2FIPJ7U6BG3N7EOZFI74XPJZOEOD4TYWXFVCIO5VDCHTVAGS6F4UKK",
};

async function read(contractId: string, method: string, ...args: xdr.ScVal[]): Promise<any> {
  const tx = new TransactionBuilder(reader, { fee: "100", networkPassphrase: REFLECTOR.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`${method} on ${contractId.slice(0, 6)} failed`);
  return scValToNative(sim.result.retval);
}

const S = 1e7; // Blend fixed-point scalar

export type YieldSource = {
  protocol: string;
  contract: string;
  aprPct: number | null;
  tvlUsdc: number;
  status: string;
  detail: string;
};

/** Blend v2 interest rate model: supply APR = borrow APR x utilization x (1 - backstop take rate). */
export async function blendUsdc(): Promise<YieldSource> {
  const pools: string[] = await read(MAINNET.blendBackstop, "reward_zone");
  const pool = pools[0];
  const usdcArg = new Address(MAINNET.usdc).toScVal();
  const [reserve, config] = await Promise.all([read(pool, "get_reserve", usdcArg), read(pool, "get_config")]);
  const c = reserve.config;
  const d = reserve.data;
  const supplied = (Number(d.b_supply) * Number(d.b_rate)) / 1e12 / S;
  const borrowed = (Number(d.d_supply) * Number(d.d_rate)) / 1e12 / S;
  const u = supplied ? borrowed / supplied : 0;
  const ut = Number(c.util) / S;
  const [r0, r1, r2, r3] = [c.r_base, c.r_one, c.r_two, c.r_three].map((v: number) => Number(v) / S);
  const irMod = Number(d.ir_mod) / S;
  let borrowApr: number;
  if (u <= ut) borrowApr = irMod * (r0 + (r1 * u) / ut);
  else if (u <= 0.95) borrowApr = irMod * (r0 + r1 + (r2 * (u - ut)) / (0.95 - ut));
  else borrowApr = irMod * (r0 + r1 + r2) + (r3 * (u - 0.95)) / 0.05;
  const take = Number(config.bstop_rate) / S;
  const supplyApr = borrowApr * u * (1 - take);
  return {
    protocol: "Blend",
    contract: pool,
    aprPct: Math.round(supplyApr * 10_000) / 100,
    tvlUsdc: Math.round(supplied),
    status: "active",
    detail: `USDC reserve in the reward-zone pool: utilization ${(u * 100).toFixed(1)} %, borrow APR ${(borrowApr * 100).toFixed(2)} %, backstop take ${(take * 100).toFixed(0)} %.`,
  };
}

/** DeFindex USDC vault: how much is invested in strategies vs idle. */
export async function defindexUsdc(): Promise<YieldSource> {
  const funds: any[] = await read(MAINNET.defindexVault, "fetch_total_managed_funds");
  const f = funds.find((x) => x.asset === MAINNET.usdc) ?? funds[0];
  const total = Number(f.total_amount) / S;
  const invested = Number(f.invested_amount) / S;
  const active = (f.strategy_allocations ?? []).filter((s: any) => !s.paused).length;
  const earning = invested > 0 && active > 0;
  return {
    protocol: "DeFindex",
    contract: MAINNET.defindexVault,
    aprPct: earning ? null : 0,
    tvlUsdc: Math.round(total),
    status: earning ? "active" : "strategies paused",
    detail: earning
      ? `${Math.round((invested / total) * 100)} % of the vault is invested across ${active} active strategies.`
      : `All ${f.strategy_allocations?.length ?? 0} strategies are paused and the vault holds its USDC idle, so it earns nothing right now.`,
  };
}

let cache: { at: number; data: YieldSource[] } | null = null;

export async function yieldSources(): Promise<YieldSource[]> {
  if (cache && Date.now() - cache.at < 120_000) return cache.data;
  const data = await Promise.all(
    [blendUsdc, defindexUsdc].map((f) =>
      f().catch((e) => ({ protocol: f.name, contract: "", aprPct: null, tvlUsdc: 0, status: "unavailable", detail: String(e.message ?? e) })),
    ),
  );
  cache = { at: Date.now(), data };
  return data;
}
