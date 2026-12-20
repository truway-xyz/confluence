import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { TESTNET, TW, USDC } from "./config.ts";

/**
 * Trustless Work single-release escrow, one per order.
 *
 * Roles for a P2P order (the party that locks USDC is the "payer"):
 *   on-ramp:  payer = P2P agent, payee = user  (user pays fiat, agent confirms)
 *   off-ramp: payer = user, payee = P2P agent  (agent pays fiat, user confirms)
 *   approver = releaseSigner = payer · serviceProvider = receiver = payee
 *   disputeResolver = platformAddress = Truway Bridge router
 */

export const twEnabled = () => TW.apiKey.length > 0;

type TwWrite = { status?: string; unsignedTransaction?: string; contractId?: string; message?: string };

async function call<T = TwWrite>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${TW.baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": TW.apiKey },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Trustless Work ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

/** Signs an unsigned XDR: locally for demo wallets, or through the user's wallet in the app. */
export type Signer = { address: string; sign: (unsignedXdr: string, label: string) => Promise<string> };

export function keypairSigner(kp: Keypair): Signer {
  return {
    address: kp.publicKey(),
    sign: async (unsigned) => {
      const tx = TransactionBuilder.fromXDR(unsigned, TESTNET.passphrase);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

async function signAndSend(unsigned: string | undefined, signer: Signer, label: string) {
  if (!unsigned) throw new Error("Trustless Work returned no transaction to sign");
  const signedXdr = await signer.sign(unsigned, label);
  const hash = Buffer.from(TransactionBuilder.fromXDR(signedXdr, TESTNET.passphrase).hash()).toString("hex");
  const response = await call<TwWrite>("/helper/send-transaction", { signedXdr });
  return { hash, response };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type EscrowStep = { step: string; signer: string; hash: string };

export async function deployEscrow(p: {
  router: Keypair;
  payer: string;
  payee: string;
  amount: number;
  engagementId: string;
  title: string;
  description: string;
}): Promise<{ contractId: string; steps: EscrowStep[] }> {
  const payload = {
    signer: p.router.publicKey(),
    engagementId: p.engagementId,
    title: p.title,
    description: p.description,
    amount: p.amount,
    platformFee: 0,
    roles: {
      approver: p.payer,
      serviceProvider: p.payee,
      releaseSigner: p.payer,
      disputeResolver: p.router.publicKey(),
      receiver: p.payee,
      platformAddress: p.router.publicKey(),
    },
    trustline: { address: USDC.issuer, symbol: USDC.code },
    milestones: [{ description: "Fiat leg confirmed by the payer" }],
  };
  let last: unknown;
  for (let i = 0; i < 5; i++) {
    try {
      const d = await call("/deployer/single-release", payload);
      const sent = await signAndSend(d.unsignedTransaction, keypairSigner(p.router), "create escrow");
      const contractId = sent.response.contractId ?? d.contractId ?? "";
      if (!contractId) throw new Error("Trustless Work returned no escrow contract id");
      return { contractId, steps: [{ step: "escrow created", signer: "router", hash: sent.hash }] };
    } catch (e) {
      last = e;
      await sleep(3000);
    }
  }
  throw last;
}

export async function fundEscrow(contractId: string, payer: Signer, amount: number): Promise<EscrowStep> {
  const r = await call("/escrow/single-release/fund-escrow", { contractId, signer: payer.address, amount });
  const s = await signAndSend(r.unsignedTransaction, payer, "fund escrow");
  return { step: "escrow funded", signer: payer.address, hash: s.hash };
}

export async function markFiatSent(contractId: string, payee: Signer, evidence: string): Promise<EscrowStep> {
  const r = await call("/escrow/single-release/change-milestone-status", {
    contractId,
    serviceProvider: payee.address,
    milestoneIndex: "0",
    newStatus: "Under Review",
    newEvidence: evidence,
  });
  const s = await signAndSend(r.unsignedTransaction, payee, "confirm fiat sent");
  return { step: "fiat sent (evidence)", signer: payee.address, hash: s.hash };
}

export async function approveAndRelease(contractId: string, payer: Signer): Promise<EscrowStep[]> {
  const a = await call("/escrow/single-release/approve-milestone", {
    contractId,
    approver: payer.address,
    milestoneIndex: "0",
  });
  const approved = await signAndSend(a.unsignedTransaction, payer, "confirm fiat received");
  const r = await call("/escrow/single-release/release-funds", { contractId, releaseSigner: payer.address });
  const released = await signAndSend(r.unsignedTransaction, payer, "release escrow");
  return [
    { step: "fiat received (approved)", signer: payer.address, hash: approved.hash },
    { step: "escrow released", signer: payer.address, hash: released.hash },
  ];
}
