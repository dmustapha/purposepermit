import { readFile } from "node:fs/promises";
import { createViemHandleClient, type Handle } from "@iexec-nox/handle";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  parseEther,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia } from "viem/chains";

const RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";
const NOX_COMPUTE = "0x24ef36ec5b626d7dcd09a98f3083c2758f0f77bf" as Address;
const HANDLE_GATEWAY = "https://gateway-testnets.noxprotocol.dev" as const;
const SUBGRAPH = "https://thegraph.ethereum-sepolia-testnet.noxprotocol.io/api/subgraphs/id/9CsccKwvgYFo72zZeU4k4wj2NEBLdWhVE3EUandgmzgo";
const PURPOSE = 7n;

type Artifact = { abi: readonly unknown[]; bytecode: Hex };

function requiredKey(): Hex {
  const value = process.env.SEPOLIA_PRIVATE_KEY;
  if (!value?.startsWith("0x") || value.length !== 66) {
    throw new Error("SEPOLIA_PRIVATE_KEY must be a disposable testnet private key");
  }
  return value as Hex;
}

async function handleClient(client: Parameters<typeof createViemHandleClient>[0]) {
  return createViemHandleClient(client, {
    gatewayUrl: HANDLE_GATEWAY,
    smartContractAddress: NOX_COMPUTE,
    subgraphUrl: SUBGRAPH,
  });
}

async function loadArtifact(): Promise<Artifact> {
  const path = new URL("../artifacts/contracts/PurposePermitGate.sol/PurposePermitGate.json", import.meta.url);
  return JSON.parse(await readFile(path, "utf8")) as Artifact;
}

async function waitForProof(
  client: Awaited<ReturnType<typeof handleClient>>,
  handle: Hex,
): Promise<{ value: boolean; decryptionProof: Hex }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      return await client.publicDecrypt<"bool">(handle as Handle<"bool">);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
  throw lastError;
}

async function main() {
  console.log("gate2: creating distinct researcher");
  const artifact = await loadArtifact();
  const owner = privateKeyToAccount(requiredKey());
  const researcher = privateKeyToAccount(generatePrivateKey());
  const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC_URL) });
  const ownerWallet = createWalletClient({ account: owner, chain: sepolia, transport: http(RPC_URL) });
  const researcherWallet = createWalletClient({ account: researcher, chain: sepolia, transport: http(RPC_URL) });
  const [ownerHandles, researcherHandles] = await Promise.all([
    handleClient(ownerWallet),
    handleClient(researcherWallet),
  ]);

  const fundingHash = await ownerWallet.sendTransaction({ to: researcher.address, value: parseEther("0.003") });
  await publicClient.waitForTransactionReceipt({ hash: fundingHash });
  console.log("gate2: researcher funded");

  const deployHash = await ownerWallet.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode });
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  const permitAddress = deployReceipt.contractAddress;
  if (!permitAddress) throw new Error("deployment did not return a contract address");
  console.log("gate2: permit deployed");

  const now = Date.now().toString();
  const permitId = keccak256(stringToHex(`purpose-permit/sepolia/${now}`));
  const nonce = keccak256(stringToHex(`purpose-permit/sepolia/nonce/${now}`));
  const expiry = BigInt(Math.floor(Date.now() / 1_000) + 3_600);
  const [purpose, uses, expires] = await Promise.all([
    ownerHandles.encryptInput(PURPOSE, "uint16", permitAddress),
    ownerHandles.encryptInput(1n, "uint256", permitAddress),
    ownerHandles.encryptInput(expiry, "uint256", permitAddress),
  ]);

  const createHash = await ownerWallet.writeContract({
    address: permitAddress,
    abi: artifact.abi,
    functionName: "createPermit",
    args: [permitId, researcher.address, purpose.handle, purpose.handleProof, uses.handle, uses.handleProof, expires.handle, expires.handleProof],
  });
  await publicClient.waitForTransactionReceipt({ hash: createHash });
  console.log("gate2: encrypted policy created");

  const request = await researcherHandles.encryptInput(PURPOSE, "uint16", permitAddress);
  console.log("gate2: researcher request encrypted");
  const evaluateHash = await researcherWallet.writeContract({
    address: permitAddress,
    abi: artifact.abi,
    functionName: "evaluate",
    args: [permitId, nonce, request.handle, request.handleProof],
  });
  await publicClient.waitForTransactionReceipt({ hash: evaluateHash });
  console.log("gate2: request evaluated");

  const authorization = await publicClient.readContract({
    address: permitAddress,
    abi: artifact.abi,
    functionName: "evaluationHandle",
    args: [permitId, nonce],
  }) as Hex;
  const verdict = await waitForProof(ownerHandles, authorization);
  console.log("gate2: gateway proof received");
  if (verdict.value !== true) throw new Error("approved request did not evaluate to true");

  const settleHash = await researcherWallet.writeContract({
    address: permitAddress,
    abi: artifact.abi,
    functionName: "finalizePermit",
    args: [permitId, nonce, verdict.decryptionProof],
  });
  await publicClient.waitForTransactionReceipt({ hash: settleHash });

  let replayRejected = false;
  try {
    await researcherWallet.writeContract({
      address: permitAddress,
      abi: artifact.abi,
      functionName: "finalizePermit",
      args: [permitId, nonce, verdict.decryptionProof],
    });
  } catch {
    replayRejected = true;
  }
  if (!replayRejected) throw new Error("replay unexpectedly reached submission");

  console.log(JSON.stringify({
    contract: permitAddress,
    researcher: researcher.address,
    fundingHash,
    deployHash,
    createHash,
    evaluateHash,
    settleHash,
    permitId,
    nonce,
    approved: verdict.value,
    replayRejected,
  }, null, 2));
}

try {
const keepAlive = setInterval(() => undefined, 1_000);
try {
  await main();
} finally {
  clearInterval(keepAlive);
}
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
