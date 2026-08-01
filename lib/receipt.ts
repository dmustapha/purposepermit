import { createPublicClient, createWalletClient, encodeAbiParameters, http, keccak256, parseAbiParameters, parseEventLogs, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { easAbi } from "./abi";
import { lifecycleVersion, type Result, type SettledPermit } from "./types";

export function resultDigest(result: Result): Hex {
  return keccak256(encodeAbiParameters(parseAbiParameters("string domain, string schemaVersion, string analysisId, string metric, uint256 valueMicros, string unit"), ["PurposePermit:result:v1", result.schemaVersion, result.analysisId, result.metric, BigInt(result.valueMicros), result.unit]));
}

export function receiptCommitment(settled: SettledPermit, digest: Hex): Hex {
  return keccak256(encodeAbiParameters(parseAbiParameters("string domain, uint256 chainId, address gateAddress, bytes32 nonceCommitment, string analysisId, string analysisVersion, bytes32 settlementTxHash, bytes32 resultDigest, string lifecycleVersion"), ["PurposePermit:receipt:v1", BigInt(settled.chainId), settled.gateAddress, settled.nonceCommitment, settled.analysisId, settled.analysisVersion, settled.settlementTxHash, digest, lifecycleVersion]));
}

export async function issueReceipt(settled: SettledPermit, result: Result): Promise<{ uid: Hex; commitment: Hex }> {
  const account = privateKeyToAccount(process.env.EAS_ISSUER_PRIVATE_KEY as Hex);
  const transport = http(process.env.SEPOLIA_RPC_URL);
  const client = createWalletClient({ account, chain: sepolia, transport });
  const publicClient = createPublicClient({ chain: sepolia, transport });
  const digest = resultDigest(result);
  const commitment = receiptCommitment(settled, digest);
  const schema = process.env.EAS_SCHEMA_UID as Hex;
  const eas = process.env.EAS_ADDRESS as Address;
  const data = encodeAbiParameters(parseAbiParameters("bytes32 receiptCommitment, bytes32 resultDigest, uint64 completedAt, uint8 outcome"), [commitment, digest, BigInt(Math.floor(Date.now() / 1000)), 1]);
  const txHash = await client.writeContract({ address: eas, abi: easAbi, functionName: "attest", args: [{ schema, data: { recipient: settled.requester, expirationTime: 0n, revocable: false, refUID: "0x0000000000000000000000000000000000000000000000000000000000000000", data, value: 0n } }] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  const uid = parseEventLogs({ abi: easAbi, logs: receipt.logs }).find((log) => log.eventName === "Attested")?.args.uid;
  if (!uid) throw new Error("EAS receipt did not emit Attested UID");
  return { uid, commitment };
}
