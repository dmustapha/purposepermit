import { analysisId } from "../lib/types.js";
import { readFileSync } from "node:fs";
const token = () => process.env.OCEAN_BRIDGE_TOKEN ?? (process.env.OCEAN_BRIDGE_TOKEN_FILE ? readFileSync(process.env.OCEAN_BRIDGE_TOKEN_FILE, "utf8").trim() : "");
async function main() { const bridge = process.env.OCEAN_BRIDGE_URL; if (!bridge || !token() || !process.env.SEPOLIA_RPC_URL) throw new Error("missing controlled-demo prerequisites"); const health = await fetch(new URL("/health", bridge), { headers: { authorization: `Bearer ${token()}` } }); if (!health.ok) throw new Error(`controlled bridge unavailable: ${health.status}`); console.log(JSON.stringify({ analysisId, bridge: "reachable", mode: "real-state-preflight", idempotent: true })); }
await main();
