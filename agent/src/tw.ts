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

async function signAndSend(unsigned: string | undefined, signer: Keypair) {
  if (!unsigned) throw new Error("Trustless Work returned no transaction to sign");
  const tx = TransactionBuilder.fromXDR(unsigned, TESTNET.passphrase);
  tx.sign(signer);
  const hash = Buffer.from(tx.hash()).toString("hex");
  const response = await call<TwWrite>("/helper/send-transaction", { signedXdr: tx.toXDR() });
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
      const sent = await signAndSend(d.unsignedTransaction, p.router);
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

export async function fundEscrow(contractId: string, payer: Keypair, amount: number): Promise<EscrowStep> {
  const r = await call("/escrow/single-release/fund-escrow", {
    contractId,
    signer: payer.publicKey(),
    amount,
  });
  const s = await signAndSend(r.unsignedTransaction, payer);
  return { step: "escrow funded", signer: payer.publicKey(), hash: s.hash };
}

export async function markFiatSent(contractId: string, payee: Keypair, evidence: string): Promise<EscrowStep> {
  const r = await call("/escrow/single-release/change-milestone-status", {
    contractId,
    serviceProvider: payee.publicKey(),
    milestoneIndex: "0",
    newStatus: "Under Review",
    newEvidence: evidence,
  });
  const s = await signAndSend(r.unsignedTransaction, payee);
  return { step: "fiat sent (evidence)", signer: payee.publicKey(), hash: s.hash };
}

export async function approveAndRelease(contractId: string, payer: Keypair): Promise<EscrowStep[]> {
  const a = await call("/escrow/single-release/approve-milestone", {
    contractId,
    approver: payer.publicKey(),
    milestoneIndex: "0",
  });
  const approved = await signAndSend(a.unsignedTransaction, payer);
  const r = await call("/escrow/single-release/release-funds", {
    contractId,
    releaseSigner: payer.publicKey(),
  });
  const released = await signAndSend(r.unsignedTransaction, payer);
  return [
    { step: "fiat received (approved)", signer: payer.publicKey(), hash: approved.hash },
    { step: "escrow released", signer: payer.publicKey(), hash: released.hash },
  ];
}
