import { mkdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { OceanJob, OceanStart } from "./types";

const base = process.env.OCEAN_BRIDGE_URL;
const bridgeToken = () => process.env.OCEAN_BRIDGE_TOKEN ?? (process.env.OCEAN_BRIDGE_TOKEN_FILE ? readFileSync(process.env.OCEAN_BRIDGE_TOKEN_FILE, "utf8").trim() : "");
const headers = () => ({ authorization: `Bearer ${bridgeToken()}`, "content-type": "application/json" });

async function call<T>(path: string, init: RequestInit): Promise<T> {
  if (!base || !bridgeToken()) throw new Error("Ocean bridge is not configured");
  const response = await fetch(new URL(path, base), { ...init, headers: { ...headers(), ...init.headers } });
  if (!response.ok) throw new Error(`Ocean bridge failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export async function startOcean(start: OceanStart): Promise<OceanJob> {
  return call<OceanJob>("/runs", { method: "POST", body: JSON.stringify({ idempotencyKey: start.idempotencyKey, analysisId: "biomarker.mean.v1" }) });
}

export async function findOceanJob(idempotencyKey: string): Promise<OceanJob | null> {
  return call<{ job: OceanJob | null }>(`/runs/by-idempotency/${encodeURIComponent(idempotencyKey)}`, { method: "GET" }).then((payload) => payload.job);
}

export async function readOceanJob(providerJobId: string): Promise<OceanJob> {
  return call<OceanJob>(`/runs/${encodeURIComponent(providerJobId)}`, { method: "GET" });
}

export async function downloadBundle(providerJobId: string): Promise<string> {
  const payload = await call<{ files: Array<{ name: string; content: string }> }>(`/runs/${encodeURIComponent(providerJobId)}/bundle`, { method: "GET" });
  const directory = join(process.env.RESULT_TMP_DIR ?? ".purpose-permit-results", providerJobId);
  await mkdir(directory, { recursive: true });
  await Promise.all(payload.files.map((file) => writeFile(join(directory, file.name), file.content, "utf8")));
  return directory;
}

export async function deleteBundle(directory: string) { await rm(directory, { recursive: true, force: true }); }
