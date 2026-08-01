import { NextResponse } from "next/server";
import { issueSession, verifyChallenge } from "../../../../lib/auth";

export async function POST(request: Request) {
  let address: unknown, message: unknown, signature: unknown;
  try { ({ address, message, signature } = await request.json()); }
  catch { return NextResponse.json({ error: "invalid request" }, { status: 400 }); }
  if (typeof address !== "string" || typeof message !== "string" || typeof signature !== "string" || !await verifyChallenge(address as `0x${string}`, message, signature as `0x${string}`)) return NextResponse.json({ error: "invalid session proof" }, { status: 401 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("purpose-permit-session", issueSession(address as `0x${string}`), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 });
  return response;
}
