import { NextResponse } from "next/server";
import { authenticatedAddress } from "../../../../lib/auth";
import { reconcileRun } from "../../../../lib/orchestrator";
import { getRunForRequester } from "../../../../lib/store";

export async function GET(request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    const requester = authenticatedAddress(request);
    const runId = (await context.params).runId;
    getRunForRequester(runId, requester);
    return NextResponse.json(await reconcileRun(runId));
  } catch (error) {
    console.error("verified-run status failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "run unavailable" }, { status: 404 });
  }
}
