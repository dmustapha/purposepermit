import { NextResponse } from "next/server";
import { getRun } from "../../../../lib/store";

export async function GET(_: Request, context: { params: Promise<{ runId: string }> }) {
  try { const row = getRun((await context.params).runId); return NextResponse.json({ gateAddress: process.env.PURPOSE_PERMIT_GATE_ADDRESS, settlementTxHash: row.settlement, receiptUid: row.receipt_uid, receiptConsumerTxHash: row.consumer_tx, replayRejected: row.replay_rejected === "1", status: row.state === "completed" ? "complete" : row.state === "failed" ? "failed" : "pending", observedAt: row.updated_at }); }
  catch { return NextResponse.json({ error: "proof unavailable" }, { status: 404 }); }
}
