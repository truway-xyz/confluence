/**
 * Wallet sign-in and per-account API keys (SEP-10 style challenge).
 *
 * 1. POST /auth/challenge { address } → a transaction signed by the server with a
 *    manage_data op sourced by the user's account (sequence 0, never submittable).
 * 2. The user signs it with their wallet and posts it to POST /auth/token.
 * 3. The server checks both signatures and the time bounds, then returns the API key
 *    bound to that address (one per account, created on first sign-in).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Account, BASE_FEE, Keypair, Operation, StrKey, Transaction, TransactionBuilder, WebAuth } from "@stellar/stellar-sdk";
import { TESTNET } from "./config.ts";

const KEYS_FILE = process.env.API_KEYS_FILE ?? ".api-keys.json";
const AUTH_SECRET = process.env.AUTH_SECRET;
const server = AUTH_SECRET ? Keypair.fromSecret(AUTH_SECRET) : Keypair.random();
const HOME = "confluence auth";

type KeyRow = { address: string; key: string; createdAt: string; requests: number; lastUsedAt?: string };
const keys: Record<string, KeyRow> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, "utf8")) : {};
const save = () => writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2), { mode: 0o600 });

export const authServer = server.publicKey();

export function challenge(address: string): string {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("address must be a G… account");
  const tx = new TransactionBuilder(new Account(server.publicKey(), "-1"), {
    fee: BASE_FEE,
    networkPassphrase: TESTNET.passphrase,
    timebounds: { minTime: Math.floor(Date.now() / 1000), maxTime: Math.floor(Date.now() / 1000) + 300 },
  })
    .addOperation(Operation.manageData({ name: HOME, value: randomBytes(48).toString("base64"), source: address }))
    .build();
  tx.sign(server);
  return tx.toXDR();
}

export function token(signedXdr: string): KeyRow {
  const tx = TransactionBuilder.fromXDR(signedXdr, TESTNET.passphrase) as Transaction;
  const op = tx.operations[0] as Operation.ManageData;
  if (tx.source !== server.publicKey() || tx.sequence !== "0" || op?.type !== "manageData" || op.name !== HOME || !op.source) {
    throw new Error("not a Confluence challenge");
  }
  const now = Date.now() / 1000;
  if (!tx.timeBounds || now > Number(tx.timeBounds.maxTime)) throw new Error("challenge expired, sign in again");
  const signedBy = (pub: string) => WebAuth.verifyTxSignedBy(tx, pub);
  if (!signedBy(server.publicKey())) throw new Error("challenge not issued by this server");
  if (!signedBy(op.source)) throw new Error("wallet signature missing or invalid");
  const address = op.source;
  keys[address] ??= { address, key: `cfx_test_${randomBytes(24).toString("base64url")}`, createdAt: new Date().toISOString(), requests: 0 };
  save();
  return keys[address];
}

/** The account behind an API key, or null. Counts usage. */
export function accountFor(apiKey: string | undefined): KeyRow | null {
  if (!apiKey) return null;
  const row = Object.values(keys).find((k) => k.key === apiKey);
  if (!row) return null;
  row.requests += 1;
  row.lastUsedAt = new Date().toISOString();
  save();
  return row;
}

export function rotate(address: string): KeyRow {
  keys[address] = { address, key: `cfx_test_${randomBytes(24).toString("base64url")}`, createdAt: new Date().toISOString(), requests: 0 };
  save();
  return keys[address];
}
