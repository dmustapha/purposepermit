import { createViemHandleClient } from "@iexec-nox/handle";
import { createWalletClient, custom, type EIP1193Provider, type WalletClient } from "viem";
import { sepolia } from "viem/chains";
import type { Address } from "./types";

declare global { interface Window { ethereum?: EIP1193Provider; } }

const publicNoxConfig = {
  NEXT_PUBLIC_NOX_COMPUTE_ADDRESS: process.env.NEXT_PUBLIC_NOX_COMPUTE_ADDRESS,
  NEXT_PUBLIC_NOX_GATEWAY_URL: process.env.NEXT_PUBLIC_NOX_GATEWAY_URL,
  NEXT_PUBLIC_NOX_SUBGRAPH_URL: process.env.NEXT_PUBLIC_NOX_SUBGRAPH_URL,
} as const;

function requiredPublicConfig(name: keyof typeof publicNoxConfig) {
  const value = publicNoxConfig[name];
  if (!value || value.startsWith("DEPLOY_")) throw new Error(`${name} is not configured for the live Sepolia permit`);
  return value;
}

export function browserWallet() {
  if (typeof window === "undefined" || !window.ethereum) throw new Error("An EIP-1193 wallet is required");
  return createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
}

type TerminalProof = { value: boolean; decryptionProof: `0x${string}` };

export async function waitForTerminalProof(
  readProof: () => Promise<TerminalProof>,
  options: { attempts?: number; delayMs?: number } = {},
) {
  const attempts = options.attempts ?? 12;
  const delayMs = options.delayMs ?? 2_500;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { return await readProof(); } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Nox terminal proof was unavailable");
}

export async function encryptFixedPurpose(wallet: WalletClient, gateAddress: Address) {
  const client = await createViemHandleClient(wallet, {
    smartContractAddress: requiredPublicConfig("NEXT_PUBLIC_NOX_COMPUTE_ADDRESS") as Address,
    gatewayUrl: requiredPublicConfig("NEXT_PUBLIC_NOX_GATEWAY_URL") as `https://${string}`,
    subgraphUrl: requiredPublicConfig("NEXT_PUBLIC_NOX_SUBGRAPH_URL") as `https://${string}`,
  });
  return { client, encryptedPurpose: await client.encryptInput(7n, "uint16", gateAddress) };
}
