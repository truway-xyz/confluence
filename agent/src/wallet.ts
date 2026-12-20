import { Asset, BASE_FEE, Horizon, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { TESTNET, USDC } from "./config.ts";

/** Helpers so anyone with a testnet wallet can try the app: status, trustline, test USDC. */

const horizon = new Horizon.Server(TESTNET.horizonUrl);
const usdcAsset = new Asset(USDC.code, USDC.issuer);

export async function walletStatus(address: string) {
  try {
    const acc = await horizon.loadAccount(address);
    const xlm = acc.balances.find((b: any) => b.asset_type === "native") as any;
    const usdc = acc.balances.find((b: any) => b.asset_code === USDC.code && b.asset_issuer === USDC.issuer) as any;
    return { exists: true, xlm: Number(xlm?.balance ?? 0), hasTrustline: !!usdc, usdc: Number(usdc?.balance ?? 0) };
  } catch {
    return { exists: false, xlm: 0, hasTrustline: false, usdc: 0 };
  }
}

export async function fundWithFriendbot(address: string) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`);
  if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`);
  return walletStatus(address);
}

async function build(address: string, op: ReturnType<typeof Operation.changeTrust>) {
  const acc = await horizon.loadAccount(address);
  return new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase })
    .addOperation(op)
    .setTimeout(300)
    .build()
    .toXDR();
}

export const trustlineXdr = (address: string) =>
  build(address, Operation.changeTrust({ asset: usdcAsset, limit: "1000000" }));

/** Swap XLM for Circle testnet USDC on the testnet DEX. */
export const testUsdcXdr = (address: string, xlm: number) =>
  build(
    address,
    Operation.pathPaymentStrictSend({
      sendAsset: Asset.native(),
      sendAmount: xlm.toFixed(7),
      destAsset: usdcAsset,
      destMin: "0.0000001",
      destination: address,
    }),
  );

export async function submitClassic(signedXdr: string) {
  const tx = TransactionBuilder.fromXDR(signedXdr, TESTNET.passphrase);
  const res = await horizon.submitTransaction(tx);
  return { hash: res.hash, link: `${TESTNET.explorer}/tx/${res.hash}` };
}
