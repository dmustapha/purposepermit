import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("Nox public configuration uses statically analyzable client env references", () => {
  const source = readFileSync(new URL("../lib/nox.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /process\.env\[name\]/);
  for (const name of [
    "NEXT_PUBLIC_NOX_COMPUTE_ADDRESS",
    "NEXT_PUBLIC_NOX_GATEWAY_URL",
    "NEXT_PUBLIC_NOX_SUBGRAPH_URL",
  ]) assert.match(source, new RegExp(`process\\.env\\.${name}`));
});

test("the catalogue exposes the approved browser proof flow without settlement recovery", () => {
  const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /browserWallet\(/);
  assert.doesNotMatch(source, /recoverSettlement/);
  assert.match(source, /One approved question\. One bounded result\./);
});
