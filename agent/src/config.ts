import { existsSync } from "node:fs";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";

for (const f of [".env", ".env.demo"]) {
  if (existsSync(f)) process.loadEnvFile(f);
}

const env = (k: string, d = "") => (process.env[k] ?? d).trim();

export const TESTNET = {
  rpcUrl: env("RPC_URL", "https://soroban-testnet.stellar.org"),
  horizonUrl: "https://horizon-testnet.stellar.org",
  passphrase: Networks.TESTNET,
  explorer: "https://stellar.expert/explorer/testnet",
};

/** Reflector lives on mainnet with every corridor we need; reads are free simulations. */
/**
 * Contract IDs are never written in code: they come from deployments.json (the showcase
 * deployment, committed), deployments.local.json (written by `npm run setup` for your own
 * router) and environment variables, in that order of precedence (env wins).
 */
const readJson = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});
const base = readJson("deployments.json");
const local = readJson("deployments.local.json");
export const DEPLOYMENTS = { ...base, ...local, usdc: { ...base.usdc, ...local.usdc }, reflector: { ...base.reflector, ...local.reflector }, blend: { ...base.blend, ...local.blend }, mainnet: { ...base.mainnet, ...local.mainnet } };

export const REFLECTOR = {
  rpcUrl: env("MAINNET_RPC_URL", "https://mainnet.sorobanrpc.com"),
  passphrase: Networks.PUBLIC,
  // Fiat exchange rates oracle (base USD, 14 decimals). Source: developers.stellar.org oracle providers.
  fxOracle: env("REFLECTOR_ID", DEPLOYMENTS.reflector.fxOracle) as string,
};

export const ROUTER_ID = env("ROUTER_ID", DEPLOYMENTS.router) as string;

/** Circle testnet USDC, the asset Trustless Work recognizes on testnet. */
export const USDC = {
  code: DEPLOYMENTS.usdc.code as string,
  issuer: env("USDC_ISSUER", DEPLOYMENTS.usdc.issuer) as string,
  contract: env("USDC_ID", DEPLOYMENTS.usdc.contract) as string,
  decimals: DEPLOYMENTS.usdc.decimals as number,
};

export const TW = {
  baseUrl: env("TW_BASE_URL", "https://dev.api.trustlesswork.com"),
  apiKey: env("TW_API_KEY"),
};

export const PORT = Number(env("PORT", "8787"));

export const CORRIDORS = ["VES", "COP", "CLP", "BRL"] as const;
export type Corridor = (typeof CORRIDORS)[number];

/** Demo wallets on testnet. Secrets come from .env.demo (see scripts/export-demo-keys.sh). */
function kp(name: string): Keypair | null {
  const s = env(name);
  return s ? Keypair.fromSecret(s) : null;
}

export const WALLETS = {
  router: kp("ROUTER_SECRET"),
  treasury: kp("TREASURY_SECRET"),
  user: kp("USER_SECRET"),
  agents: {
    VES: kp("AGENT_VES_SECRET"),
    COP: kp("AGENT_COP_SECRET"),
    CLP: kp("AGENT_CLP_SECRET"),
    BRL: kp("AGENT_BRL_SECRET"),
  } as Record<Corridor, Keypair | null>,
};

export function signerFor(address: string): Keypair | null {
  const all = [WALLETS.router, WALLETS.treasury, WALLETS.user, ...Object.values(WALLETS.agents)];
  return all.find((k) => k?.publicKey() === address) ?? null;
}
