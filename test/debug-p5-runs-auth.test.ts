import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/runs/route";
import { POST as createChallenge } from "../app/api/session/challenge/route";
import { POST as verifySession } from "../app/api/session/verify/route";

test("run creation rejects an unauthenticated request with 401", async () => {
  const response = await POST(new Request("http://localhost/api/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ settlementTxHash: "0x1234" }),
  }));

  assert.equal(response.status, 401);
});

test("session challenge rejects malformed JSON with 400", async () => {
  const response = await createChallenge(new Request("http://localhost/api/session/challenge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{malformed",
  }));

  assert.equal(response.status, 400);
});

test("session verification rejects malformed JSON with 400", async () => {
  const response = await verifySession(new Request("http://localhost/api/session/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{malformed",
  }));

  assert.equal(response.status, 400);
});
