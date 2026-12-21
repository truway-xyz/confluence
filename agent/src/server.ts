import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { CORRIDORS, PORT, ROUTER_ID, TESTNET, WALLETS, type Corridor } from "./config.ts";
import { AGENTS, RAMPS, type Side } from "./market.ts";
import { quote, runs, startOrder, submitSignature } from "./router.ts";
import { yieldSources } from "./yield.ts";
import * as wallet from "./wallet.ts";
import { StrKey } from "@stellar/stellar-sdk";
import { rateHistory, referenceRate } from "./reflector.ts";
import * as chain from "./chain.ts";
import { twEnabled } from "./tw.ts";
import * as blend from "./blend.ts";
import * as auth from "./auth.ts";
import { BLEND_TESTNET } from "./blend.ts";
import { REFLECTOR, USDC } from "./config.ts";
import { rpc as sorobanRpc, scValToNative } from "@stellar/stellar-sdk";

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-API-Key, Authorization",
  });
  res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

async function body(req: IncomingMessage): Promise<any> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function parseOrder(input: Record<string, unknown>) {
  const corridor = String(input.corridor ?? "").toUpperCase() as Corridor;
  const side = String(input.side ?? "onramp") as Side;
  const usdc = Number(input.usdc);
  if (!CORRIDORS.includes(corridor)) throw new Error(`corridor must be one of ${CORRIDORS.join(", ")}`);
  if (side !== "onramp" && side !== "offramp") throw new Error("side must be onramp or offramp");
  if (!(usdc > 0) || usdc > 5000) throw new Error("usdc must be between 0 and 5000");
  return { corridor, side, usdc };
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const path = url.pathname;

    // Wallet sign-in (SEP-10 style), dashboard sessions and API keys.
    if (req.method === "POST" && path === "/auth/challenge") {
      const { address } = await body(req);
      return send(res, 200, { xdr: auth.challenge(String(address)), networkPassphrase: TESTNET.passphrase, server: auth.authServer });
    }
    if (req.method === "POST" && path === "/auth/token") {
      const { signedXdr } = await body(req);
      return send(res, 200, auth.token(String(signedXdr)));
    }
    const bearer = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    const sessionAddr = auth.sessionAccount(bearer);
    if (path === "/keys" || path.startsWith("/keys/")) {
      if (!sessionAddr) return send(res, 401, { error: "sign in with your wallet" });
      if (req.method === "GET" && path === "/keys") return send(res, 200, { address: sessionAddr, keys: auth.listKeys(sessionAddr) });
      if (req.method === "POST" && path === "/keys") {
        const { name } = await body(req);
        return send(res, 201, auth.createKey(sessionAddr, String(name ?? "")));
      }
      const rv = path.match(/^\/keys\/(key_[a-f0-9]+)\/revoke$/);
      if (req.method === "POST" && rv) return send(res, 200, auth.revokeKey(sessionAddr, rv[1]));
      return send(res, 404, { error: "not found" });
    }
    if (req.method === "POST" && /^\/(orders|treasury)/.test(path)) {
      const caller = auth.keyAccount(req.headers["x-api-key"] as string | undefined) ?? sessionAddr;
      if (!caller) return send(res, 401, { error: "missing or invalid X-API-Key" });
    }
    if (req.method === "GET" && path === "/") {
      return send(res, 200, {
        name: "Confluence routing agent",
        router: ROUTER_ID,
        explorer: `${TESTNET.explorer}/contract/${ROUTER_ID}`,
        escrow: twEnabled() ? "trustless-work" : "simulated",
        corridors: CORRIDORS,
        contracts: [
          { name: "Confluence router", id: ROUTER_ID, network: "testnet", role: "pool, bonds, ramps, orders" },
          { name: "USDC (Circle)", id: USDC.contract, network: "testnet", role: "settlement asset" },
          { name: "Reflector FX oracle", id: REFLECTOR.fxOracle, network: "mainnet", role: "reference rates" },
          { name: "Blend pool", id: BLEND_TESTNET.pool, network: "testnet", role: "treasury idle yield" },
          { name: "Trustless Work", id: "single-release escrow per order", network: "testnet", role: "P2P escrow" },
        ],
      });
    }
    if (req.method === "GET" && path === "/reference/history") {
      const c = (url.searchParams.get("corridor") ?? "VES").toUpperCase() as Corridor;
      if (!CORRIDORS.includes(c)) return send(res, 400, { error: "unknown corridor" });
      return send(res, 200, { corridor: c, points: await rateHistory(c, 24) });
    }
    if (req.method === "GET" && path === "/reference") {
      const refs = await Promise.all(CORRIDORS.map((c) => referenceRate(c)));
      return send(res, 200, refs);
    }
    if (req.method === "GET" && path === "/quote") {
      const o = parseOrder(Object.fromEntries(url.searchParams));
      return send(res, 200, await quote(o.corridor, o.side, o.usdc));
    }
    if (req.method === "POST" && path === "/orders") {
      const b = await body(req);
      const o = parseOrder(b);
      if (b.user && !StrKey.isValidEd25519PublicKey(b.user)) throw new Error("user must be a Stellar G... address");
      const outcome = b.outcome === "default" ? "default" : "complete";
      return send(res, 202, await startOrder(o.corridor, o.side, o.usdc, { user: b.user, outcome }));
    }
    const sign = path.match(/^\/orders\/([\w-]+)\/sign$/);
    if (req.method === "POST" && sign) {
      const b = await body(req);
      submitSignature(sign[1], String(b.signedXdr ?? ""));
      return send(res, 200, runs.get(sign[1]));
    }
    // Treasury idle allocation in Blend (testnet): real supply and withdraw from the treasury wallet.
    if (path === "/treasury/blend" || path.startsWith("/treasury/blend/")) {
      const kp = WALLETS.treasury;
      if (!kp) return send(res, 400, { error: "TREASURY_SECRET missing: run npm run setup" });
      const action = path.split("/")[3];
      let hash: string | undefined;
      if (req.method === "POST" && action === "faucet") hash = await blend.blendFaucet(kp);
      else if (req.method === "POST" && (action === "supply" || action === "withdraw")) {
        const usdc = Number((await body(req)).usdc);
        if (!(usdc > 0)) return send(res, 400, { error: "usdc must be > 0" });
        hash = action === "supply" ? await blend.blendSupply(kp, usdc) : await blend.blendWithdraw(kp, usdc);
      } else if (!(req.method === "GET" && !action)) return send(res, 404, { error: "not found" });
      const position = await blend.blendPosition(kp.publicKey());
      return send(res, 200, {
        treasury: kp.publicKey(),
        ...position,
        ...(hash ? { hash, link: `${TESTNET.explorer}/tx/${hash}` } : {}),
        note: "Blend testnet runs its own test USDC; on mainnet Blend's reserve is Circle USDC, the asset the router holds.",
      });
    }
    // On-chain activity: the router's latest contract events, read from Stellar RPC.
    if (req.method === "GET" && path === "/activity") {
      const server = new sorobanRpc.Server(TESTNET.rpcUrl);
      const latest = await server.getLatestLedger();
      const startLedger = Math.max(latest.sequence - 10_000, 1);
      const ev = await server.getEvents({ startLedger, filters: [{ type: "contract", contractIds: [ROUTER_ID] }], limit: 200 });
      const rows = ev.events.slice(-25).reverse().map((e) => {
        const topic = e.topic.map((t) => { try { return scValToNative(t); } catch { return "?"; } });
        return { ledger: e.ledger, at: e.ledgerClosedAt, tx: e.txHash, event: String(topic[0] ?? "event"), link: `${TESTNET.explorer}/tx/${e.txHash}` };
      });
      return send(res, 200, { latestLedger: latest.sequence, events: rows });
    }
    if (req.method === "GET" && path === "/yield") {
      const [sources, pool] = await Promise.all([yieldSources(), chain.poolState()]);
      const blend = sources.find((s) => s.protocol === "Blend");
      return send(res, 200, {
        sources,
        idleUsdc: pool.liquidity,
        idleYieldPerYearUsdc: blend?.aprPct ? Math.round(pool.liquidity * blend.aprPct) / 100 : 0,
        note: "Mainnet rates read live. The treasury allocation below is a real deposit in Blend testnet.",
      });
    }
    const w = path.match(/^\/wallet\/(G[A-Z2-7]{55})(?:\/(trustline|test-usdc|friendbot))?$/);
    if (w) {
      const [, address, action] = w;
      if (req.method === "GET" && !action) return send(res, 200, await wallet.walletStatus(address));
      if (req.method === "POST" && action === "friendbot") return send(res, 200, await wallet.fundWithFriendbot(address));
      if (req.method === "POST" && action === "trustline") return send(res, 200, { xdr: await wallet.trustlineXdr(address) });
      if (req.method === "POST" && action === "test-usdc") {
        const b = await body(req);
        return send(res, 200, { xdr: await wallet.testUsdcXdr(address, Math.min(Number(b.xlm ?? 500), 5000)) });
      }
    }
    if (req.method === "POST" && path === "/submit") {
      const b = await body(req);
      return send(res, 200, await wallet.submitClassic(String(b.signedXdr ?? "")));
    }
    if (req.method === "GET" && path === "/orders") {
      return send(res, 200, [...runs.values()].reverse());
    }
    const m = path.match(/^\/orders\/([\w-]+)$/);
    if (req.method === "GET" && m) {
      const run = runs.get(m[1]);
      return run ? send(res, 200, run) : send(res, 404, { error: "order not found" });
    }
    if (req.method === "GET" && path === "/pool") {
      const [pool, treasury] = await Promise.all([
        chain.poolState(),
        WALLETS.treasury ? chain.usdcBalance(WALLETS.treasury.publicKey()) : 0,
      ]);
      const agents = await Promise.all(
        CORRIDORS.map((c) => (WALLETS.agents[c] ? chain.agentState(WALLETS.agents[c]!.publicKey()) : null)),
      );
      const bonds = agents.reduce((s, a) => s + (a?.bond ?? 0), 0);
      return send(res, 200, { ...pool, bonds, bondCoverage: pool.outstanding ? bonds / pool.outstanding : null, treasuryWalletUsdc: treasury });
    }
    if (req.method === "GET" && path === "/agents") {
      const list = await Promise.all(
        CORRIDORS.map(async (c) => {
          const kp = WALLETS.agents[c];
          const onchain = kp ? await chain.agentState(kp.publicKey()) : null;
          return { corridor: c, ...AGENTS[c], onchain };
        }),
      );
      return send(res, 200, list);
    }
    if (req.method === "GET" && path === "/ramps") {
      const list = await Promise.all(RAMPS.map(async (r) => ({ ...r, onchain: await chain.rampState(r.id) })));
      return send(res, 200, list);
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 400, { error: e instanceof Error ? e.message : String(e) });
  }
});

server.listen(PORT, () => {
  console.log(`Confluence agent on http://localhost:${PORT} · router ${ROUTER_ID} · escrow ${twEnabled() ? "Trustless Work" : "simulated"}`);
});
