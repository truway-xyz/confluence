/**
 * Treasury idle allocation on Blend (testnet).
 *
 * The pool keeps the liquidity agents need for credit; a treasury can park the rest in Blend
 * and earn the supply rate. On mainnet Blend's USDC reserve is Circle USDC, the same asset the
 * router holds. On testnet Blend runs its own test USDC (issuer GATALT…), so this module moves
 * that token, obtained from Blend's testnet faucet, and keeps it apart from the router's USDC.
 */
import { Horizon, Keypair, TransactionBuilder, contract } from "@stellar/stellar-sdk";
import { TESTNET } from "./config.ts";

export const BLEND_TESTNET = {
  pool: process.env.BLEND_POOL ?? "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF",
  usdc: process.env.BLEND_USDC ?? "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
  usdcAsset: "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
  faucet: process.env.BLEND_FAUCET ?? "https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets",
};

const S = 1e7;
const horizon = new Horizon.Server(TESTNET.horizonUrl);

// Blend request types (pool.submit).
const SUPPLY = 0;
const WITHDRAW = 1;

async function poolClient(kp: Keypair) {
  return contract.Client.from({
    contractId: BLEND_TESTNET.pool,
    rpcUrl: TESTNET.rpcUrl,
    networkPassphrase: TESTNET.passphrase,
    publicKey: kp.publicKey(),
    ...contract.basicNodeSigner(kp, TESTNET.passphrase),
  });
}

async function reserve() {
  const c: any = await contract.Client.from({ contractId: BLEND_TESTNET.pool, rpcUrl: TESTNET.rpcUrl, networkPassphrase: TESTNET.passphrase });
  const [r, cfg] = await Promise.all([c.get_reserve({ asset: BLEND_TESTNET.usdc }), c.get_config()]);
  return { r: r.result, cfg: cfg.result };
}

/** Same Blend v2 interest model used for mainnet in yield.ts, applied to the testnet reserve. */
export async function blendTestnetRate() {
  const { r, cfg } = await reserve();
  const c = r.config;
  const d = r.data;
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
  const supplyApr = borrowApr * u * (1 - Number(cfg.bstop_rate) / S);
  return { index: Number(c.index), bRate: Number(d.b_rate) / 1e12, aprPct: Math.round(supplyApr * 10_000) / 100, utilizationPct: Math.round(u * 1000) / 10 };
}

/** Wallet balance of Blend's testnet USDC (classic asset, read from Horizon). */
export async function blendUsdcBalance(address: string): Promise<number> {
  const acc = await horizon.loadAccount(address).catch(() => null);
  const [code, issuer] = BLEND_TESTNET.usdcAsset.split(":");
  const b = acc?.balances.find((x: any) => x.asset_code === code && x.asset_issuer === issuer) as any;
  return b ? Number(b.balance) : 0;
}

export async function blendPosition(address: string) {
  const [rate, c] = await Promise.all([
    blendTestnetRate(),
    contract.Client.from({ contractId: BLEND_TESTNET.pool, rpcUrl: TESTNET.rpcUrl, networkPassphrase: TESTNET.passphrase }),
  ]);
  const pos: any = (await (c as any).get_positions({ address })).result;
  // Soroban maps come back as [key, value] pairs.
  const entry = (pos.supply as [number, bigint][]).find(([k]) => Number(k) === rate.index);
  const bTokens = entry ? Number(entry[1]) : 0;
  const supplied = (bTokens * rate.bRate) / S;
  return {
    pool: BLEND_TESTNET.pool,
    asset: BLEND_TESTNET.usdcAsset,
    suppliedUsdc: Math.round(supplied * 1e7) / 1e7,
    walletUsdc: await blendUsdcBalance(address),
    aprPct: rate.aprPct,
    utilizationPct: rate.utilizationPct,
    yieldPerYearUsdc: Math.round(supplied * rate.aprPct) / 100,
  };
}

/** Blend's testnet faucet returns a tx signed by the issuer (trustlines + test tokens); the wallet co-signs it. */
export async function blendFaucet(kp: Keypair): Promise<string> {
  const res = await fetch(`${BLEND_TESTNET.faucet}?userId=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`Blend faucet ${res.status}`);
  const tx = TransactionBuilder.fromXDR((await res.text()).trim(), TESTNET.passphrase);
  tx.sign(kp);
  const out = await horizon.submitTransaction(tx);
  return out.hash;
}

async function submit(kp: Keypair, type: number, usdc: number): Promise<string> {
  const pool: any = await poolClient(kp);
  const me = kp.publicKey();
  const tx = await pool.submit({
    from: me,
    spender: me,
    to: me,
    requests: [{ address: BLEND_TESTNET.usdc, amount: BigInt(Math.round(usdc * S)), request_type: type }],
  });
  const sent = await tx.signAndSend();
  return sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "";
}

export const blendSupply = (kp: Keypair, usdc: number) => submit(kp, SUPPLY, usdc);
export const blendWithdraw = (kp: Keypair, usdc: number) => submit(kp, WITHDRAW, usdc);
