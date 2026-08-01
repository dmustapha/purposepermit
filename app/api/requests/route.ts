import { NextResponse } from "next/server";
import { authenticatedAddress } from "../../../lib/auth";

export async function POST(request: Request) {
  try {
    authenticatedAddress(request);
    const body = await request.json();
    const allowed = ["analysisId", "analysisVersion", "permitId", "nonceCommitment"];
    if (!body || Object.keys(body).some((key) => !allowed.includes(key)) || body.analysisId !== "biomarker.mean.v1" || body.analysisVersion !== "1" || typeof body.permitId !== "string" || typeof body.nonceCommitment !== "string") return NextResponse.json({ error: "invalid fixed request" }, { status: 400 });
    return NextResponse.json({ state: "awaiting-settlement", permitId: body.permitId, nonceCommitment: body.nonceCommitment });
  } catch { return NextResponse.json({ error: "wallet session required" }, { status: 401 }); }
}
