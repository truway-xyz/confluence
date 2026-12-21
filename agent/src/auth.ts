/**
 * Wallet sign-in (SEP-10 style challenge) and API keys.
 *
 * Sign-in: POST /auth/challenge { address } returns a server-signed transaction with a
 * manage_data op sourced by the user's account (sequence 0, never submittable). The wallet
 * signs it; POST /auth/token verifies both signatures with the SDK's WebAuth and returns a
 * session token for the dashboard.
 *
 * API keys: created per account from the dashboard, named, shown once, stored as SHA-256
 * hashes, listed with prefix and usage, revocable. Apps send them as X-API-Key.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Account, BASE_FEE, Keypair, Operation, StrKey, Transaction, TransactionBuilder, WebAuth } from "@stellar/stellar-sdk";
import { TESTNET } from "./config.ts";

const FILE = process.env.API_KEYS_FILE ?? ".api-keys.json";
const server = process.env.AUTH_SECRET ? Keypair.fromSecret(process.env.AUTH_SECRET) : Keypair.random();
const HOME = "confluence auth";

export type ApiKey = { id: string; name: string; prefix: string; hash: string; createdAt: string; lastUsedAt?: string; requests: number; revokedAt?: string };
type Store = { keys: Record<string, ApiKey[]>; sessions: Record<string, { address: string; expiresAt: number }> };
const loaded = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const db: Store = { keys: loaded.keys && !Array.isArray(loaded.keys) ? loaded.keys : {}, sessions: loaded.sessions ?? {} };
const save = () => writeFileSync(FILE, JSON.stringify(db, null, 2), { mode: 0o600 });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const publicKey = ({ hash: _h, ...rest }: ApiKey) => rest;

export const authServer = server.publicKey();

export function challenge(address: string): string {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("address must be a G… account");
  const now = Math.floor(Date.now() / 1000);
  const tx = new TransactionBuilder(new Account(server.publicKey(), "-1"), {
    fee: BASE_FEE,
    networkPassphrase: TESTNET.passphrase,
    timebounds: { minTime: now, maxTime: now + 300 },
  })
    .addOperation(Operation.manageData({ name: HOME, value: randomBytes(48).toString("base64"), source: address }))
    .build();
  tx.sign(server);
  return tx.toXDR();
}

/** Verifies the signed challenge and opens a 12 h dashboard session. */
export function token(signedXdr: string) {
  const tx = TransactionBuilder.fromXDR(signedXdr, TESTNET.passphrase) as Transaction;
  const op = tx.operations[0] as Operation.ManageData;
  if (tx.source !== server.publicKey() || tx.sequence !== "0" || op?.type !== "manageData" || op.name !== HOME || !op.source) {
    throw new Error("not a Confluence challenge");
  }
  if (!tx.timeBounds || Date.now() / 1000 > Number(tx.timeBounds.maxTime)) throw new Error("challenge expired, sign in again");
  if (!WebAuth.verifyTxSignedBy(tx, server.publicKey())) throw new Error("challenge not issued by this server");
  if (!WebAuth.verifyTxSignedBy(tx, op.source)) throw new Error("wallet signature missing or invalid");
  const session = `cfx_sess_${randomBytes(24).toString("base64url")}`;
  db.sessions[sha(session)] = { address: op.source, expiresAt: Date.now() + 12 * 3600_000 };
  save();
  return { address: op.source, session };
}

export function sessionAccount(session: string | undefined): string | null {
  const s = session ? db.sessions[sha(session)] : undefined;
  return s && s.expiresAt > Date.now() ? s.address : null;
}

export function createKey(address: string, name: string) {
  const secret = `cfx_test_${randomBytes(24).toString("base64url")}`;
  const row: ApiKey = {
    id: `key_${randomBytes(6).toString("hex")}`,
    name: name.slice(0, 40) || "Default",
    prefix: secret.slice(0, 13),
    hash: sha(secret),
    createdAt: new Date().toISOString(),
    requests: 0,
  };
  (db.keys[address] ??= []).push(row);
  save();
  return { ...publicKey(row), secret };
}

export function listKeys(address: string) {
  return (db.keys[address] ?? []).map(publicKey);
}

export function revokeKey(address: string, id: string) {
  const row = (db.keys[address] ?? []).find((k) => k.id === id);
  if (!row) throw new Error("key not found");
  row.revokedAt ??= new Date().toISOString();
  save();
  return publicKey(row);
}

/** The account behind an API key, or null. Counts usage. */
export function keyAccount(apiKey: string | undefined): string | null {
  if (!apiKey) return null;
  const h = sha(apiKey);
  for (const [address, rows] of Object.entries(db.keys)) {
    const row = rows.find((k) => k.hash === h && !k.revokedAt);
    if (row) {
      row.requests += 1;
      row.lastUsedAt = new Date().toISOString();
      save();
      return address;
    }
  }
  return null;
}
