import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { Hex, RunStatus } from "./types";

export type StoredRun = { id: string; nonce: Hex; requester: string; settlement: Hex; idempotency: string; state: RunStatus; provider_job_id: string | null; result_json: string | null; receipt_uid: Hex | null; receipt_commitment: Hex | null; consumer_tx: Hex | null; replay_rejected: string | null; updated_at: string };
const db = new Database(process.env.RUN_DB_PATH ?? "purpose-permit.sqlite");
db.exec("create table if not exists runs (id text primary key, nonce text unique not null, requester text not null, settlement text not null, idempotency text unique not null, state text not null, provider_job_id text, result_json text, receipt_uid text, receipt_commitment text, consumer_tx text, replay_rejected text, updated_at text not null)");
db.exec("create table if not exists session_challenges (nonce text primary key, address text not null, expires_at text not null)");
db.exec("create table if not exists wallet_sessions (token text primary key, address text not null, expires_at text not null)");
if (!(db.prepare("pragma table_info(runs)").all() as Array<{ name: string }>).some((column) => column.name === "receipt_commitment")) db.exec("alter table runs add column receipt_commitment text");
if (!(db.prepare("pragma table_info(runs)").all() as Array<{ name: string }>).some((column) => column.name === "replay_rejected")) db.exec("alter table runs add column replay_rejected text");

export function reserveRun(nonce: Hex, requester: string, settlement: Hex): StoredRun {
  const row = { id: randomUUID(), nonce, requester: requester.toLowerCase(), settlement, idempotency: randomUUID(), state: "reserved", updated_at: new Date().toISOString() } as const;
  db.prepare("insert or ignore into runs (id, nonce, requester, settlement, idempotency, state, updated_at) values (@id, @nonce, @requester, @settlement, @idempotency, @state, @updated_at)").run(row);
  return getRunByNonce(nonce);
}

export function reserveChallenge(nonce: string, address: string, expiresAt: string) {
  db.prepare("insert into session_challenges (nonce, address, expires_at) values (?, ?, ?)").run(nonce, address.toLowerCase(), expiresAt);
}

export function consumeChallenge(nonce: string): { address: string; expiresAt: string } | undefined {
  const row = db.prepare("delete from session_challenges where nonce = ? returning address, expires_at").get(nonce) as { address: string; expires_at: string } | undefined;
  return row && { address: row.address, expiresAt: row.expires_at };
}

export function reserveSession(token: string, address: string, expiresAt: string) {
  db.prepare("insert into wallet_sessions (token, address, expires_at) values (?, ?, ?)").run(token, address.toLowerCase(), expiresAt);
}

export function getSession(token: string): { address: string; expiresAt: string } | undefined {
  const row = db.prepare("select address, expires_at from wallet_sessions where token = ?").get(token) as { address: string; expires_at: string } | undefined;
  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("delete from wallet_sessions where token = ?").run(token);
    return undefined;
  }
  return { address: row.address, expiresAt: row.expires_at };
}

export function claimOceanStart(id: string): boolean {
  return db.prepare("update runs set state = 'starting', updated_at = ? where id = ? and state = 'reserved'").run(new Date().toISOString(), id).changes === 1;
}

export function updateRun(id: string, state: RunStatus, fields: Record<string, string | null> = {}): StoredRun {
  const clauses = ["state = @state", "updated_at = @updatedAt", ...Object.keys(fields).map((key) => `${key} = @${key}`)];
  db.prepare(`update runs set ${clauses.join(", ")} where id = @id`).run({ id, state, updatedAt: new Date().toISOString(), ...fields });
  return getRun(id);
}

export function getRun(id: string): StoredRun {
  const row = db.prepare("select * from runs where id = ?").get(id) as StoredRun | undefined;
  if (!row) throw new Error("run not found");
  return row;
}

export function getRunByNonce(nonce: Hex): StoredRun {
  const row = db.prepare("select * from runs where nonce = ?").get(nonce) as StoredRun | undefined;
  if (!row) throw new Error("run not found");
  return row;
}

export function getRunForRequester(id: string, requester: string): StoredRun {
  const row = getRun(id);
  if (row.requester !== requester.toLowerCase()) throw new Error("requester does not own run");
  return row;
}
