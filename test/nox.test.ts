import { strict as assert } from "node:assert";
import { test } from "node:test";
import { waitForTerminalProof } from "../lib/nox.js";

test("retries a pending public decryption and returns its terminal boolean", async () => {
  let attempts = 0;
  const proof = await waitForTerminalProof(async () => {
    attempts += 1;
    if (attempts < 3) throw new Error("proof pending");
    return { value: true, decryptionProof: "0x01" as `0x${string}` };
  }, { attempts: 3, delayMs: 0 });
  assert.equal(attempts, 3);
  assert.equal(proof.value, true);
});

test("fails closed after the bounded public-decryption retry budget", async () => {
  await assert.rejects(
    waitForTerminalProof(async () => { throw new Error("gateway unavailable"); }, { attempts: 2, delayMs: 0 }),
    /gateway unavailable/,
  );
});
