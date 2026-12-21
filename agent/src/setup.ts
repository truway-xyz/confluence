/**
 * One-command testnet setup for anyone who clones the repo:
 *   npm run setup
 * Creates fresh wallets, funds them with Friendbot, gets Circle testnet USDC on the DEX,
 * deploys a new bridge-router from artifacts/bridge_router.wasm, seeds it (treasury
 * deposit, four bonded agents, five ramps) and writes everything to .env.demo.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { blendFaucet, blendSupply } from "./blend.ts";
import { TESTNET, USDC as USDC_CFG } from "./config.ts";
import { createHash, randomBytes } from "node:crypto";
import {
  Address,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
  contract,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const RPC = TESTNET.rpcUrl;
const PASS = TESTNET.passphrase;
const USDC = new Asset(USDC_CFG.code, USDC_CFG.issuer);
const USDC_SAC = USDC_CFG.contract;
const U = 10_000_000n;

const server = new rpc.Server(RPC);
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const step = (m: string) => console.log(`• ${m}`);

const W = {
  admin: Keypair.random(),
  router: Keypair.random(),
  treasury: Keypair.random(),
  user: Keypair.random(),
  VES: Keypair.random(),
  COP: Keypair.random(),
  CLP: Keypair.random(),
  BRL: Keypair.random(),
};

async function friendbot(kp: Keypair) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
    if (r.ok) return;
    await sleep(2000);
  }
  throw new Error(`friendbot failed for ${kp.publicKey()}`);
}

async function classic(kp: Keypair, ops: xdr.Operation[]) {
  const acc = await horizon.loadAccount(kp.publicKey());
  const b = new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: PASS });
  ops.forEach((o) => b.addOperation(o));
  const tx = b.setTimeout(60).build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}

async function soroban(kp: Keypair, op: xdr.Operation) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "1000000", networkPassphrase: PASS }).addOperation(op).setTimeout(60).build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`send failed: ${JSON.stringify(sent.errorResult)}`);
  for (let i = 0; i < 30; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return r;
    if (r.status === "FAILED") throw new Error(`tx ${sent.hash} failed`);
    await sleep(1500);
  }
  throw new Error(`tx ${sent.hash} timed out`);
}

async function client(kp: Keypair, contractId: string): Promise<any> {
  return contract.Client.from({
    contractId,
    rpcUrl: RPC,
    networkPassphrase: PASS,
    publicKey: kp.publicKey(),
    ...contract.basicNodeSigner(kp, PASS),
  });
}

async function main() {
  step("creating and funding 8 testnet wallets with Friendbot");
  await Promise.all(Object.values(W).map(friendbot));

  step("adding Circle testnet USDC trustlines and swapping XLM for USDC on the testnet DEX");
  const buys: [Keypair, string][] = [
    [W.treasury, "2500"],
    [W.user, "500"],
    [W.VES, "600"],
    [W.COP, "600"],
    [W.CLP, "600"],
    [W.BRL, "600"],
    [W.router, "10"],
  ];
  await Promise.all(
    buys.map(([kp, xlm]) =>
      classic(kp, [
        Operation.changeTrust({ asset: USDC, limit: "1000000" }),
        Operation.pathPaymentStrictSend({
          sendAsset: Asset.native(),
          sendAmount: xlm,
          destAsset: USDC,
          destMin: "0.0000001",
          destination: kp.publicKey(),
        }),
      ]),
    ),
  );

  step("uploading the bridge-router WASM");
  const wasm = readFileSync(new URL("../artifacts/bridge_router.wasm", import.meta.url));
  await soroban(W.admin, Operation.uploadContractWasm({ wasm }));
  const wasmHash = createHash("sha256").update(wasm).digest();

  step("deploying a fresh router (0.5 % pool fee, credit line 2x the bond)");
  const created = await soroban(
    W.admin,
    Operation.createCustomContract({
      address: new Address(W.admin.publicKey()),
      wasmHash,
      salt: randomBytes(32),
      constructorArgs: [
        new Address(W.admin.publicKey()).toScVal(),
        new Address(W.router.publicKey()).toScVal(),
        new Address(USDC_SAC).toScVal(),
        nativeToScVal(50, { type: "u32" }),
        nativeToScVal(20_000, { type: "u32" }),
      ],
    }),
  );
  const routerId = scValToNative(created.returnValue!) as string;
  console.log(`  router ${routerId}`);

  step("treasury deposits 1,000 USDC into the pool");
  const t = await client(W.treasury, routerId);
  await (await t.deposit({ treasury: W.treasury.publicKey(), assets: 1_000n * U })).signAndSend();

  step("four P2P agents post a 150 USDC bond each (VES, COP, CLP, BRL)");
  for (const c of ["VES", "COP", "CLP", "BRL"] as const) {
    const a = await client(W[c], routerId);
    await (await a.register_agent({ agent: W[c].publicKey(), bond: 150n * U, corridors: [c] })).signAndSend();
  }

  step("registering existing ramps (Bitso, BlindPay, Abroad, CLPX, MoneyGram)");
  const admin = await client(W.admin, routerId);
  const ramps: [string, string[]][] = [
    ["bitso", ["COP"]],
    ["blindpay", ["COP"]],
    ["abroad", ["COP", "BRL"]],
    ["clpx", ["CLP"]],
    ["moneygram", ["VES", "COP"]],
  ];
  for (const [id, corridors] of ramps) {
    await (await admin.set_ramp({ id, corridors, active: true })).signAndSend();
  }

  // Treasury idle allocation: Blend testnet faucet, then supply. Non-fatal (external faucet).
  try {
    step("treasury parks idle test USDC in Blend (testnet faucet, then supply 800)");
    await blendFaucet(W.treasury);
    await blendSupply(W.treasury, 800);
  } catch (e) {
    console.log(`  skipped Blend allocation: ${(e as Error).message}. Retry later with: npm run blend -- faucet && npm run blend -- supply 800`);
  }

  const env = [
    `ROUTER_ID=${routerId}`,
    `ADMIN_SECRET=${W.admin.secret()}`,
    `ROUTER_SECRET=${W.router.secret()}`,
    `TREASURY_SECRET=${W.treasury.secret()}`,
    `USER_SECRET=${W.user.secret()}`,
    `AGENT_VES_SECRET=${W.VES.secret()}`,
    `AGENT_COP_SECRET=${W.COP.secret()}`,
    `AGENT_CLP_SECRET=${W.CLP.secret()}`,
    `AGENT_BRL_SECRET=${W.BRL.secret()}`,
  ].join("\n");
  writeFileSync(".env.demo", env + "\n", { mode: 0o600 });
  // Your own deployment, read by config.ts ahead of the committed showcase deployment.
  writeFileSync("deployments.local.json", JSON.stringify({ network: "testnet", router: routerId, deployedAt: new Date().toISOString() }, null, 2) + "\n");
  console.log(`\nDone. Wrote .env.demo (testnet keys) and deployments.local.json. Router: https://stellar.expert/explorer/testnet/contract/${routerId}`);
  console.log("Next: npm run quote -- VES onramp 200   ·   npm run demo -- VES onramp 200   ·   npm start");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
