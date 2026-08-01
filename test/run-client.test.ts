import { strict as assert } from "node:assert";
import { test } from "node:test";
import { waitForRunTerminal, type SafeRun } from "../lib/run-client.js";

test("polls an opaque run until a safe terminal state", async () => {
  const states: SafeRun["status"][] = ["submitted", "running", "completed"];
  const run = await waitForRunTerminal(async () => ({ runId: "opaque-id", status: states.shift()!, settlementTxHash: "0x01", observedAt: "now" }), { delayMs: 0 });
  assert.equal(run.status, "completed");
  assert.equal("providerJobId" in run, false);
});
