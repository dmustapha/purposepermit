import { NextResponse } from "next/server";
import { authenticatedAddress } from "../../../lib/auth";
import { createRun } from "../../../lib/orchestrator";

export async function POST(request: Request) {
  let requester: ReturnType<typeof authenticatedAddress>;
  try {
    requester = authenticatedAddress(request);
  } catch {
    return NextResponse.json({ error: "wallet session required" }, { status: 401 });
  }

  try {
    const { settlementTxHash } = await request.json();
    return NextResponse.json(await createRun(settlementTxHash, requester));
  } catch { return NextResponse.json({ error: "unable to create a verified run" }, { status: 409 }); }
}
