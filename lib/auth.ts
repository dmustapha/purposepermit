import { randomUUID } from "node:crypto";
import { verifyMessage, type Address } from "viem";
import { consumeChallenge, getSession, reserveChallenge, reserveSession } from "./store";

export function createChallenge(address: Address) {
  const nonce = randomUUID();
  reserveChallenge(nonce, address, new Date(Date.now() + 300000).toISOString());
  return `PurposePermit session ${nonce}`;
}

export async function verifyChallenge(address: Address, message: string, signature: `0x${string}`) {
  const nonce = message.split(" ").at(-1) ?? "";
  const record = consumeChallenge(nonce);
  return Boolean(record && new Date(record.expiresAt).getTime() > Date.now() && record.address === address.toLowerCase() && await verifyMessage({ address, message, signature }));
}

export function issueSession(address: Address) {
  const token = randomUUID();
  reserveSession(token, address, new Date(Date.now() + 300000).toISOString());
  return token;
}

export function authenticatedAddress(request: Request): Address {
  const token = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith("purpose-permit-session="))?.slice("purpose-permit-session=".length);
  const session = token ? getSession(token) : undefined;
  if (!session) throw new Error("wallet session required");
  return session.address as Address;
}
