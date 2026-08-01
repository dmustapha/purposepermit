import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Database from "better-sqlite3";
import { ProviderInstance } from "@oceanprotocol/lib";
import { JsonRpcProvider, Wallet } from "ethers";
import { reduceAlgorithmLog } from "./result-reducer.js";

const host = process.env.OCEAN_BRIDGE_HOST ?? "127.0.0.1";
const port = Number(process.env.OCEAN_BRIDGE_PORT ?? "17777");
const nodeUrl = process.env.OCEAN_NODE_URL ?? "http://127.0.0.1:18000";
const tokenPath = process.env.OCEAN_BRIDGE_TOKEN_FILE ?? ".purpose-permit-bridge-token";
const database = new Database(process.env.OCEAN_BRIDGE_DB_PATH ?? "purpose-permit-bridge.sqlite");
const observedJobId = process.env.OCEAN_BRIDGE_OBSERVED_JOB_ID;
const observedIdempotency = process.env.OCEAN_BRIDGE_OBSERVED_IDEMPOTENCY;

database.exec("create table if not exists bridge_runs (idempotency text primary key, provider_job_id text not null, state text not null, starts integer not null, updated_at text not null)");

if (observedJobId && observedIdempotency) {
  database.prepare("insert or ignore into bridge_runs values (?, ?, 'succeeded', 1, ?)").run(observedIdempotency, observedJobId, new Date().toISOString());
}

function token(): string {
  if (!existsSync(tokenPath)) writeFileSync(tokenPath, randomBytes(32).toString("hex"), { mode: 0o600 });
  return readFileSync(tokenPath, "utf8").trim();
}

function respond(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(payload));
}

function authorised(request: IncomingMessage): boolean {
  return request.headers.authorization === `Bearer ${token()}`;
}

async function body(request: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
}

function jobId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as Record<string, unknown>;
  for (const key of ["jobId", "job_id", "id"]) if (typeof value[key] === "string") return value[key] as string;
  return null;
}

function signer(): Wallet {
  const key = process.env.SEPOLIA_PRIVATE_KEY;
  const rpc = process.env.SEPOLIA_RPC_URL;
  if (!key || !rpc) throw new Error("Ocean Node result signer is not configured");
  return new Wallet(key, new JsonRpcProvider(rpc));
}

function state(job: unknown): "accepted" | "running" | "succeeded" | "failed" {
  const record = job as { status?: number; terminationDetails?: { exitCode?: number } };
  if (record.status === 70) return record.terminationDetails?.exitCode === 0 ? "succeeded" : "failed";
  return record.status && record.status >= 80 ? "failed" : "running";
}

async function status(providerJobId: string): Promise<"accepted" | "running" | "succeeded" | "failed"> {
  const job = await ProviderInstance.computeStatus(nodeUrl, signer(), providerJobId.slice(providerJobId.indexOf("-") + 1));
  const value = Array.isArray(job) ? job[0] : job;
  if (!value) throw new Error("Ocean Node job was not found");
  return state(value);
}

async function bundle(providerJobId: string): Promise<{ files: Array<{ name: "result.json"; content: string }> }> {
  const result = await ProviderInstance.getComputeResult(nodeUrl, signer(), providerJobId, 2);
  let raw = "";
  for await (const chunk of result) raw += Buffer.from(chunk).toString("utf8");
  return { files: [reduceAlgorithmLog(raw)] };
}

function run(providerJobId: string): { provider_job_id: string; state: string } | undefined {
  return database.prepare("select provider_job_id, state from bridge_runs where provider_job_id = ?").get(providerJobId) as { provider_job_id: string; state: string } | undefined;
}

async function start(idempotencyKey: string): Promise<{ providerJobId: string; state: string }> {
  const existing = database.prepare("select provider_job_id, state from bridge_runs where idempotency = ?").get(idempotencyKey) as { provider_job_id: string; state: string } | undefined;
  if (existing) return { providerJobId: existing.provider_job_id, state: existing.state };
  const configured = process.env.OCEAN_NODE_C2D_REQUEST_JSON;
  if (!configured) throw new Error("Ocean Node C2D request is not configured");
  const request = JSON.parse(configured) as Record<string, unknown>;
  const response = await fetch(new URL("/api/services/compute", nodeUrl), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": idempotencyKey }, body: JSON.stringify(request) });
  if (!response.ok) throw new Error(`Ocean Node rejected C2D start: ${response.status}`);
  const id = jobId(await response.json());
  if (!id) throw new Error("Ocean Node start response has no job identifier");
  database.prepare("insert into bridge_runs values (?, ?, 'accepted', 1, ?)").run(idempotencyKey, id, new Date().toISOString());
  return { providerJobId: id, state: "accepted" };
}

const server = createServer(async (request, response) => {
  try {
    if (!authorised(request)) return respond(response, 401, { error: "unauthorised" });
    if (request.method === "GET" && request.url === "/health") {
      const upstream = await fetch(nodeUrl);
      return respond(response, upstream.ok ? 200 : 503, { status: upstream.ok ? "ready" : "unavailable" });
    }
    if (request.method === "POST" && request.url === "/runs") {
      const input = await body(request) as Record<string, unknown>;
      if (input.analysisId !== "biomarker.mean.v1" || typeof input.idempotencyKey !== "string" || !input.idempotencyKey) return respond(response, 400, { error: "invalid fixed run request" });
      return respond(response, 200, await start(input.idempotencyKey));
    }
    const match = request.url?.match(/^\/runs\/by-idempotency\/([^/]+)$/);
    if (request.method === "GET" && match) {
      const row = database.prepare("select provider_job_id, state, starts from bridge_runs where idempotency = ?").get(decodeURIComponent(match[1])) as { provider_job_id: string; state: string; starts: number } | undefined;
      return respond(response, 200, { job: row ? { providerJobId: row.provider_job_id, state: row.state, startCount: row.starts } : null });
    }
    const bundleMatch = request.url?.match(/^\/runs\/([^/]+)\/bundle$/);
    if (request.method === "GET" && bundleMatch) {
      const row = run(decodeURIComponent(bundleMatch[1]));
      if (!row) return respond(response, 404, { error: "run not found" });
      if (await status(row.provider_job_id) !== "succeeded") return respond(response, 409, { error: "result is not ready" });
      return respond(response, 200, await bundle(row.provider_job_id));
    }
    const runMatch = request.url?.match(/^\/runs\/([^/]+)$/);
    if (request.method === "GET" && runMatch) {
      const row = run(decodeURIComponent(runMatch[1]));
      if (!row) return respond(response, 404, { error: "run not found" });
      const current = await status(row.provider_job_id);
      database.prepare("update bridge_runs set state = ?, updated_at = ? where provider_job_id = ?").run(current, new Date().toISOString(), row.provider_job_id);
      return respond(response, 200, { providerJobId: row.provider_job_id, state: current });
    }
    return respond(response, 404, { error: "not found" });
  } catch (error) {
    return respond(response, 503, { error: error instanceof Error ? error.message : "bridge failure" });
  }
});

server.listen(port, host, () => console.log(`PurposePermit Ocean bridge listening on ${host}:${port}`));
