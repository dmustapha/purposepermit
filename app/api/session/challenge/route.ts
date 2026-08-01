import { NextResponse } from "next/server";
import { createChallenge } from "../../../../lib/auth";

export async function POST(request: Request) {
  let address: unknown;
  try { ({ address } = await request.json()); }
  catch { return NextResponse.json({ error: "invalid request" }, { status: 400 }); }
  if (typeof address !== "string" || !address.startsWith("0x")) return NextResponse.json({ error: "invalid address" }, { status: 400 });
  return NextResponse.json({ message: createChallenge(address as `0x${string}`) });
}
