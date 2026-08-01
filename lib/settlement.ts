import { createPublicClient, http, parseEventLogs, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { gateAbi } from "./abi";
import { analysisId, analysisVersion, type SettledPermit } from "./types";

export async function verifySettlement(txHash: Hex, gateAddress: Address, requester: Address): Promise<SettledPermit> {
  const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) });
  const receipt = await client.getTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success" || receipt.to?.toLowerCase() !== gateAddress.toLowerCase()) throw new Error("settlement receipt is not a successful gate transaction");
  const log = parseEventLogs({ abi: gateAbi, logs: receipt.logs }).find((item) => item.eventName === "PermitSettled" && item.address.toLowerCase() === gateAddress.toLowerCase());
  if (!log || log.args.requester?.toLowerCase() !== requester.toLowerCase()) throw new Error("canonical PermitSettled event is absent or requester mismatches");
  return { permitId: log.args.permitId, nonceCommitment: log.args.nonceCommitment, requester, analysisId, analysisVersion, settlementTxHash: txHash, gateAddress, chainId: sepolia.id };
}
