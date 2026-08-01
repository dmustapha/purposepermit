import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("the catalogue exposes the approved bounded live-flow entry point", () => {
  const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.match(source, /One approved question\. One bounded result\./);
  assert.match(source, /No data download\. No free-form query\./);
  assert.match(source, /Connect wallet/);
  assert.match(source, /Request approved analysis/);
  assert.match(source, /browserWallet\(/);
  assert.match(source, /const publicConfig = \{/);
  assert.doesNotMatch(source, /process\.env\[name\]/);
  assert.doesNotMatch(source, /Historical evidence is currently read-only/);
});
