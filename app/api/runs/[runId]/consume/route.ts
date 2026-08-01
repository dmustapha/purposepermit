import { createPublicClient, http, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { NextResponse } from "next/server";
import { consumerAbi } from "../../../../../lib/abi";
import { authenticatedAddress } from "../../../../../lib/auth";
import { assertReceiptConsumption } from "../../../../../lib/receipt-consumption";
import { getRunForRequester, updateRun } from "../../../../../lib/store";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    const requester = authenticatedAddress(request);
    const row = getRunForRequester((await context.params).runId, requester);
    const { transactionHash } = await request.json();
    if (typeof transactionHash !== "string" || !row.receipt_uid || !row.receipt_commitment) throw new Error("receipt is not ready");
    if (row.consumer_tx && row.consumer_tx !== transactionHash) throw new Error("receipt consumption already recorded");
    const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) });
    const [receipt, transaction] = await Promise.all([client.getTransactionReceipt({ hash: transactionHash as Hex }), client.getTransaction({ hash: transactionHash as Hex })]);
    if (receipt.status !== "success" || transaction.from.toLowerCase() !== requester.toLowerCase()) throw new Error("consumer transaction is not a successful requester transaction");
    assertReceiptConsumption(receipt.logs, process.env.EAS_RECEIPT_CONSUMER_ADDRESS as Address, row.receipt_uid, row.receipt_commitment, requester);
    let replayRejected = false;
    try { await client.simulateContract({ account: requester as Address, address: process.env.EAS_RECEIPT_CONSUMER_ADDRESS as Address, abi: consumerAbi, functionName: "consume", args: [row.receipt_uid, row.receipt_commitment] }); } catch { replayRejected = true; }
    if (!replayRejected) throw new Error("receipt replay was not rejected");
    return NextResponse.json(updateRun(row.id, "completed", { consumer_tx: transactionHash as Hex, replay_rejected: "1" }));
  } catch { return NextResponse.json({ error: "receipt consumption unavailable" }, { status: 409 }); }
}
