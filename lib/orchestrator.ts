import { deleteBundle, downloadBundle, findOceanJob, readOceanJob, startOcean } from "./ocean";
import { issueReceipt } from "./receipt";
import { validateResultBundle } from "./result";
import { claimOceanStart, getRun, reserveRun, updateRun } from "./store";
import { verifySettlement } from "./settlement";
import type { Address, Hex, RunView } from "./types";

export async function createRun(txHash: Hex, requester: Address): Promise<RunView> {
  const settled = await verifySettlement(txHash, process.env.PURPOSE_PERMIT_GATE_ADDRESS as Address, requester);
  const row = reserveRun(settled.nonceCommitment, requester, txHash);
  if (!claimOceanStart(row.id)) return toRunView(getRun(row.id));
  try {
    const job = await startOcean({ idempotencyKey: row.idempotency, orderCommitment: settled.nonceCommitment });
    return toRunView(updateRun(row.id, job.state === "failed" ? "failed" : "submitted", { provider_job_id: job.providerJobId }));
  } catch (error) {
    console.error("controlled bridge start failed", error instanceof Error ? error.message : error);
    return toRunView(updateRun(row.id, "unresolved"));
  }
}

export async function reconcileRun(runId: string): Promise<RunView> {
  let row = getRun(runId);
  if (["completed", "failed"].includes(row.state)) return toRunView(row);
  if (!row.provider_job_id) {
    const recovered = await findOceanJob(row.idempotency);
    if (!recovered) return toRunView(updateRun(runId, "unresolved"));
    row = updateRun(runId, recovered.state === "failed" ? "failed" : "submitted", { provider_job_id: recovered.providerJobId });
  }
  const job = await readOceanJob(row.provider_job_id as string);
  if (job.state !== "succeeded") return toRunView(updateRun(runId, job.state === "failed" ? "failed" : "running"));
  let directory = "";
  try {
    updateRun(runId, "validating");
    directory = await downloadBundle(job.providerJobId);
    const result = await validateResultBundle(directory);
    const settled = await verifySettlement(row.settlement, process.env.PURPOSE_PERMIT_GATE_ADDRESS as Address, row.requester as Address);
    const receipt = await issueReceipt(settled, result);
    return toRunView(updateRun(runId, "completed", { result_json: JSON.stringify(result), receipt_uid: receipt.uid, receipt_commitment: receipt.commitment }));
  } catch { return toRunView(updateRun(runId, "failed")); }
  finally { if (directory) await deleteBundle(directory); }
}

function toRunView(row: any): RunView {
  return { runId: row.id, status: row.state, settlementTxHash: row.settlement, result: row.result_json ? JSON.parse(row.result_json) : undefined, receiptUid: row.receipt_uid ?? undefined, receiptCommitment: row.receipt_commitment ?? undefined, receiptConsumerAddress: process.env.EAS_RECEIPT_CONSUMER_ADDRESS as Address | undefined, receiptConsumerTxHash: row.consumer_tx ?? undefined, observedAt: row.updated_at };
}
