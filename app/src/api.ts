export const API = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8787";

export type Session = { address: string; session: string };
export type KeyRow = { id: string; name: string; prefix: string; createdAt: string; lastUsedAt?: string; requests: number; revokedAt?: string };
export const session = {
  get: (): Session | null => {
    const v = JSON.parse(localStorage.getItem("cfx_session") ?? "null");
    return v?.session ? v : null;
  },
  set: (s: Session | null) => (s ? localStorage.setItem("cfx_session", JSON.stringify(s)) : localStorage.removeItem("cfx_session")),
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const tok = session.get()?.session;
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(init?.headers ?? {}) },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

export type Corridor = "VES" | "COP" | "CLP" | "BRL";
export type Side = "onramp" | "offramp";

export type Route = {
  kind: "p2p" | "p2p_pool" | "ramp";
  provider: string;
  providerName: string;
  available: boolean;
  rate: number;
  fiat: number;
  costPct: number;
  etaMin: number;
  score: number;
  rails: string;
  origin: "published" | "estimate" | "simulated";
  reason: string;
  why?: { code: string; [k: string]: string | number };
};

export type Quote = {
  corridor: Corridor;
  side: Side;
  usdc: number;
  reference: { fiatPerUsd: number; timestamp: number; source: string };
  routes: Route[];
  best: Route | null;
};

export type Step = { at: string; step: string; hash?: string; link?: string; note?: string };

export type Order = {
  id: string;
  onchainId?: number;
  corridor: Corridor;
  side: Side;
  usdc: number;
  user: string;
  route: Route;
  escrow?: string;
  escrowMode: string;
  wallet: "demo" | "external";
  status: "running" | "awaiting_signature" | "completed" | "defaulted" | "failed";
  pending?: { label: string; xdr: string };
  fee?: number;
  steps: Step[];
  error?: string;
  createdAt: string;
};

export type Pool = {
  totalAssets: number;
  liquidity: number;
  outstanding: number;
  shareValue: number;
  feesEarned: number;
  bonds: number;
};

export type Agent = {
  corridor: Corridor;
  name: string;
  city: string;
  rails: string;
  inventoryUsdc: number;
  onchain: { address: string; bond: number; creditAvailable: number; completed: number; defaulted: number } | null;
};

export type Ramp = {
  id: string;
  name: string;
  corridors: Corridor[];
  sides: Side[];
  feePct: number;
  origin: string;
  rails: Record<string, string>;
  onchain: { active: boolean; corridors: string[] } | null;
};

export type YieldInfo = {
  sources: { protocol: string; contract: string; aprPct: number | null; tvlUsdc: number; status: string; detail: string }[];
  idleUsdc: number;
  idleYieldPerYearUsdc: number;
};

export type WalletStatus = { exists: boolean; xlm: number; hasTrustline: boolean; usdc: number };

export type BlendTreasury = {
  treasury: string;
  pool: string;
  asset: string;
  suppliedUsdc: number;
  walletUsdc: number;
  aprPct: number;
  utilizationPct: number;
  yieldPerYearUsdc: number;
  hash?: string;
  link?: string;
  note: string;
};

export const api = {
  challenge: (address: string) => req<{ xdr: string }>("/auth/challenge", { method: "POST", body: JSON.stringify({ address }) }),
  token: (signedXdr: string) => req<Session>("/auth/token", { method: "POST", body: JSON.stringify({ signedXdr }) }),
  keys: () => req<{ address: string; keys: KeyRow[] }>("/keys"),
  createKey: (name: string) => req<KeyRow & { secret: string }>("/keys", { method: "POST", body: JSON.stringify({ name }) }),
  revokeKey: (id: string) => req<KeyRow>(`/keys/${id}/revoke`, { method: "POST" }),
  references: () => req<{ corridor: Corridor; fiatPerUsd: number; timestamp: number; source: string }[]>("/reference"),
  blend: () => req<BlendTreasury>("/treasury/blend"),
  blendAction: (action: "supply" | "withdraw" | "faucet", usdc = 0) =>
    req<BlendTreasury>(`/treasury/blend/${action}`, { method: "POST", body: JSON.stringify({ usdc }) }),
  info: () =>
    req<{ router: string; explorer: string; escrow: string; contracts?: { name: string; id: string; network: string; role: string }[] }>("/"),
  activity: () =>
    req<{ latestLedger: number; events: { ledger: number; at: string; tx: string; event: string; link: string }[] }>("/activity"),
  quote: (corridor: Corridor, side: Side, usdc: number) =>
    req<Quote>(`/quote?corridor=${corridor}&side=${side}&usdc=${usdc}`),
  order: (body: { corridor: Corridor; side: Side; usdc: number; user?: string }) =>
    req<Order>("/orders", { method: "POST", body: JSON.stringify(body) }),
  getOrder: (id: string) => req<Order>(`/orders/${id}`),
  orders: () => req<Order[]>("/orders"),
  sign: (id: string, signedXdr: string) =>
    req<Order>(`/orders/${id}/sign`, { method: "POST", body: JSON.stringify({ signedXdr }) }),
  pool: () => req<Pool>("/pool"),
  history: (c: Corridor) => req<{ corridor: Corridor; points: { t: number; fiatPerUsd: number }[] }>(`/reference/history?corridor=${c}`),
  agents: () => req<Agent[]>("/agents"),
  ramps: () => req<Ramp[]>("/ramps"),
  yield: () => req<YieldInfo>("/yield"),
  wallet: (a: string) => req<WalletStatus>(`/wallet/${a}`),
  friendbot: (a: string) => req<WalletStatus>(`/wallet/${a}/friendbot`, { method: "POST" }),
  trustlineXdr: (a: string) => req<{ xdr: string }>(`/wallet/${a}/trustline`, { method: "POST" }),
  testUsdcXdr: (a: string, xlm = 100) =>
    req<{ xdr: string }>(`/wallet/${a}/test-usdc`, { method: "POST", body: JSON.stringify({ xlm }) }),
  submit: (signedXdr: string) => req<{ hash: string; link: string }>("/submit", { method: "POST", body: JSON.stringify({ signedXdr }) }),
};
