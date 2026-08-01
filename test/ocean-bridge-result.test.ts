import { strict as assert } from "node:assert";
import { test } from "node:test";
import { reduceAlgorithmLog } from "../bridge/result-reducer.js";

test("reduces the fixed algorithm log to the strict aggregate bundle", () => {
  const bundle = reduceAlgorithmLog("mean_biomarker_score=0.495\n");
  assert.deepEqual(bundle, {
    name: "result.json",
    content: JSON.stringify({
      schemaVersion: "purpose-permit/result/v1",
      analysisId: "biomarker.mean.v1",
      metric: "mean_biomarker_score",
      value: 0.495,
      unit: "normalized score",
    }),
  });
});

test("rejects logs without exactly one bounded aggregate", () => {
  assert.throws(() => reduceAlgorithmLog("mean_biomarker_score=0.2\nmean_biomarker_score=0.3"));
});

test("reduces a bounded aggregate after an Ocean result header", () => {
  const bundle = reduceAlgorithmLog("\u0001\u0000\u0000\u0000\u0000\u0000\u0000\u001bmean_biomarker_score=0.495\n");
  assert.equal(JSON.parse(bundle.content).value, 0.495);
});
