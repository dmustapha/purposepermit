import { strict as assert } from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { validateResultBundle } from "../lib/result.js";

test("accepts only the five-key bounded aggregate", async () => {
  const directory = await mkdtemp(join(tmpdir(), "purpose-permit-"));
  try {
    await writeFile(join(directory, "result.json"), JSON.stringify({ schemaVersion: "purpose-permit/result/v1", analysisId: "biomarker.mean.v1", metric: "mean_biomarker_score", value: 0.495, unit: "normalized score" }));
    const result = await validateResultBundle(directory);
    assert.equal(result.valueMicros, 495000);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
