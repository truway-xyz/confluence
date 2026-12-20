import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";

// Stellar Wallets Kit v2: Freighter, xBull, Albedo, Lobstr, Rabet, Hana and more behind one modal.
StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });

export async function connectWallet(): Promise<string> {
  const { address } = await StellarWalletsKit.authModal();
  return address;
}

export async function signXdr(xdr: string, address: string): Promise<string> {
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    address,
    networkPassphrase: Networks.TESTNET,
  });
  return signedTxXdr;
}

export async function disconnectWallet() {
  await StellarWalletsKit.disconnect().catch(() => {});
}
