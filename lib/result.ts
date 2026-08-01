import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { analysisId, metric, resultSchemaVersion, unit, type Result } from "./types";

export async function validateResultBundle(directory: string): Promise<Result> {
  const names = await readdir(directory);
  if (names.filter((name) => name === "result.json").length !== 1) throw new Error("output bundle must contain exactly one result.json");
  const raw = await readFile(join(directory, "result.json"), "utf8");
  if (Buffer.byteLength(raw, "utf8") > 4096) throw new Error("result.json exceeds 4 KiB");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("result.json is not UTF-8 JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result must be an object");
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.join(",") !== "analysisId,metric,schemaVersion,unit,value") throw new Error("result keys are not exact");
  if (record.schemaVersion !== resultSchemaVersion || record.analysisId !== analysisId || record.metric !== metric || record.unit !== unit || typeof record.value !== "number" || !Number.isFinite(record.value) || record.value < 0 || record.value > 1) throw new Error("result violates fixed aggregate contract");
  const valueMicros = Math.round(record.value * 1000000);
  if (Math.abs(record.value * 1000000 - valueMicros) > 1e-9) throw new Error("value has more than six decimal places");
  return { schemaVersion: resultSchemaVersion, analysisId, metric, value: record.value, unit, valueMicros } as Result;
}
