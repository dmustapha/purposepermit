import { strict as assert } from "node:assert";
import { test } from "node:test";

const base = process.env.APP_BASE_URL as string;
const cookie = process.env.TEST_SESSION_COOKIE as string;
const settlementTxHash = process.env.TEST_SETTLEMENT_TX as string;

async function start() {
  return fetch(`${base}/api/runs`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ settlementTxHash }) });
}

const integrationInputsPresent = Boolean(base && cookie && settlementTxHash && process.env.OCEAN_BRIDGE_URL && process.env.OCEAN_BRIDGE_TOKEN && process.env.TEST_IDEMPOTENCY_KEY);

test("one settled nonce creates one Ocean job through duplicates and crash recovery", { timeout: 180000, skip: !integrationInputsPresent }, async () => {
  const [first, second] = await Promise.all([start(), start()]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const a = await first.json();
  const b = await second.json();
  assert.equal(a.runId, b.runId);
  const resumed = await fetch(`${base}/api/runs/${a.runId}`, { headers: { cookie } });
  assert.equal(resumed.status, 200);
  const provider = await fetch(`${process.env.OCEAN_BRIDGE_URL}/runs/by-idempotency/${encodeURIComponent(process.env.TEST_IDEMPOTENCY_KEY as string)}`, { headers: { authorization: `Bearer ${process.env.OCEAN_BRIDGE_TOKEN}` } });
  assert.equal(provider.status, 200);
  const payload = await provider.json();
  assert.equal(payload.job.startCount, 1);
});
