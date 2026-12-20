import { existsSync } from "node:fs";
import { Keypair, Networks } from "@stellar/stellar-sdk";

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
export const REFLECTOR = {
  rpcUrl: env("MAINNET_RPC_URL", "https://mainnet.sorobanrpc.com"),
  passphrase: Networks.PUBLIC,
  // Fiat exchange rates oracle (base USD, 14 decimals). Source: developers.stellar.org oracle providers.
  fxOracle: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
};

export const ROUTER_ID = env("ROUTER_ID", "CAALUPJJAKLCWW4G4NB5WQQPDKVDFCFBL3M53PDHCO4N2F2FSXWN54ED");

/** Circle testnet USDC, the asset Trustless Work recognizes on testnet. */
export const USDC = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  decimals: 7,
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
