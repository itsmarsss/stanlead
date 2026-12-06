// Tests only: a signed-in request for any owner key (D67). Personal routes take their owner only
// from a session, so route tests sign in as the owner whose data they set up. The session row is
// written directly, keyed by the owner the test uses; the token is random like a real one.
import { createHash, randomBytes } from "node:crypto";
import { putSession } from "../db";

/** Headers that sign a request in as `ownerKey`: `{ authorization: "Bearer …" }`. */
export function authAs(ownerKey: string, phone = "+15550100199"): { authorization: string } {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  putSession({ tokenHash: createHash("sha256").update(token).digest("hex"), ownerKey, phone, createdAt: now, lastSeen: now });
  return { authorization: `Bearer ${token}` };
}
