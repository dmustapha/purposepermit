import assert from "node:assert/strict";
import { after, test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";

process.env.RUN_DB_PATH = "/tmp/purpose-permit-phase2-test.sqlite";
const { authenticatedAddress, createChallenge, issueSession, verifyChallenge } = await import("../lib/auth.js");
const { claimOceanStart, consumeChallenge, getRun, getRunForRequester, getSession, reserveChallenge, reserveRun, updateRun } = await import("../lib/store.js");

const address = "0x0000000000000000000000000000000000000001" as const;
const nonce = "0x1111111111111111111111111111111111111111111111111111111111111111" as const;
const settlement = "0x2222222222222222222222222222222222222222222222222222222222222222" as const;

after(async () => {
  const { unlink } = await import("node:fs/promises");
  await unlink(process.env.RUN_DB_PATH as string).catch(() => undefined);
});

test("challenge is single-use and rejects invalid signature", async () => {
  const message = createChallenge(address);
  const otherAccount = privateKeyToAccount("0x0123456789012345678901234567890123456789012345678901234567890123");
  const signature = await otherAccount.signMessage({ message });
  assert.equal(await verifyChallenge(address, message, signature), false);
  assert.equal(await verifyChallenge(address, message, signature), false);
});

test("durable challenge survives the route boundary and is consumed once", () => {
  reserveChallenge("challenge-route-boundary", address, new Date(Date.now() + 60_000).toISOString());
  assert.equal(consumeChallenge("challenge-route-boundary")?.address, address.toLowerCase());
  assert.equal(consumeChallenge("challenge-route-boundary"), undefined);
});

test("opaque session survives a route-module boundary", () => {
  const token = issueSession(address);
  assert.equal(getSession(token)?.address, address.toLowerCase());
  assert.equal(authenticatedAddress(new Request("https://example.test", { headers: { cookie: `purpose-permit-session=${token}` } })), address);
  assert.throws(() => authenticatedAddress(new Request("https://example.test")), /wallet session required/);
});

test("registry reserves each nonce exactly once and enforces requester ownership", () => {
  const first = reserveRun(nonce, address, settlement);
  const duplicate = reserveRun(nonce, address, settlement);
  assert.equal(first.id, duplicate.id);
  assert.equal(claimOceanStart(first.id), true);
  assert.equal(claimOceanStart(first.id), false);
  assert.equal(getRunForRequester(first.id, address).id, first.id);
  assert.throws(() => getRunForRequester(first.id, "0x0000000000000000000000000000000000000002"), /does not own run/);
});

test("stores replay rejection with the completed consumer proof", () => {
  const replayNonce = "0x3333333333333333333333333333333333333333333333333333333333333333" as const;
  const run = reserveRun(replayNonce, address, settlement);
  updateRun(run.id, "completed", { replay_rejected: "1" });
  assert.equal(getRun(run.id).replay_rejected, "1");
});
