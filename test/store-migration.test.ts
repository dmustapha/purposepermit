import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("run reservations name their columns for legacy database compatibility", () => {
  const source = readFileSync(new URL("../lib/store.ts", import.meta.url), "utf8");
  assert.match(source, /insert or ignore into runs \(id, nonce, requester, settlement, idempotency, state, updated_at\)/);
});
