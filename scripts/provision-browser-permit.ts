import { readFile, writeFile } from "node:fs/promises";
import { createViemHandleClient } from "@iexec-nox/handle";
import { createPublicClient, createWalletClient, http, keccak256, stringToHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

async function main() {
  const envPath = new URL("../.env", import.meta.url);
  const envText = await readFile(envPath, "utf8");
  const env = Object.fromEntries(envText.split("\n").flatMap((line) => {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    return match ? [[match[1], match[2]]] : [];
  }));
  const required = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is required`);
    return value;
  };
  const gate = required("PURPOSE_PERMIT_GATE_ADDRESS") as Address;
  const account = privateKeyToAccount(required("SEPOLIA_PRIVATE_KEY") as Hex);
  const transport = http(required("SEPOLIA_RPC_URL"));
  const client = createWalletClient({ account, chain: sepolia, transport });
  const publicClient = createPublicClient({ chain: sepolia, transport });
  const handle = await createViemHandleClient(client, {
    smartContractAddress: "0x24ef36ec5b626d7dcd09a98f3083c2758f0f77bf",
    gatewayUrl: "https://gateway-testnets.noxprotocol.dev",
    subgraphUrl: "https://thegraph.ethereum-sepolia-testnet.noxprotocol.io/api/subgraphs/id/9CsccKwvgYFo72zZeU4k4wj2NEBLdWhVE3EUandgmzgo",
  });
  const permitId = keccak256(stringToHex(`purpose-permit/browser/${crypto.randomUUID()}`));
  const analysis = keccak256(stringToHex("biomarker.mean.v1/1"));
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 21_600);
  const [purpose, uses, expires] = await Promise.all([
    handle.encryptInput(7n, "uint16", gate),
    handle.encryptInput(1n, "uint256", gate),
    handle.encryptInput(expiry, "uint256", gate),
  ]);
  const artifactPath = new URL("../artifacts/contracts/PurposePermitGate.sol/PurposePermitGate.json", import.meta.url);
  const artifact = JSON.parse(await readFile(artifactPath, "utf8")) as { abi: readonly unknown[] };
  const hash = await client.writeContract({ address: gate, abi: artifact.abi, functionName: "createPermit", args: [permitId, account.address, analysis, purpose.handle, purpose.handleProof, uses.handle, uses.handleProof, expires.handle, expires.handleProof] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("browser permit transaction failed");
  const updates: Record<string, string> = {
    NEXT_PUBLIC_NOX_COMPUTE_ADDRESS: "0x24ef36ec5b626d7dcd09a98f3083c2758f0f77bf",
    NEXT_PUBLIC_NOX_GATEWAY_URL: "https://gateway-testnets.noxprotocol.dev",
    NEXT_PUBLIC_NOX_SUBGRAPH_URL: "https://thegraph.ethereum-sepolia-testnet.noxprotocol.io/api/subgraphs/id/9CsccKwvgYFo72zZeU4k4wj2NEBLdWhVE3EUandgmzgo",
    NEXT_PUBLIC_PURPOSE_PERMIT_GATE_ADDRESS: gate,
    NEXT_PUBLIC_PURPOSE_PERMIT_ID: permitId,
  };
  const nextEnv = Object.entries(updates).reduce((text, [key, value]) => text.match(new RegExp(`^${key}=`, "m")) ? text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`, envText);
  await writeFile(envPath, nextEnv, { mode: 0o600 });
  console.log(JSON.stringify({ gate, permitId, researcher: account.address, createPermitTx: hash }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
