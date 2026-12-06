// Tests only: a signed-in request for any owner key (D67). Personal routes take their owner only
// from a session, so route tests sign in as the owner whose data they set up. The session row is
// written directly, keyed by the owner the test uses; the token is random like a real one.
import { createHash, randomBytes } from "node:crypto";
import { putSession } from "../db";
import { claimKey } from "../memory";

/** Headers that sign a request in as `ownerKey`: `{ authorization: "Bearer …" }`. */
export function authAs(ownerKey: string, phone = "+15550100199"): { authorization: string } {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  putSession({ tokenHash: createHash("sha256").update(token).digest("hex"), ownerKey, phone, createdAt: now, lastSeen: now });
  return { authorization: `Bearer ${token}` };
}

/**
 * Signs a pre-D67 test request in as the owner its old `owner` claim named (the `?owner=` query or
 * the JSON body's `owner`), so a test of two owners keeps reading as one. No (valid) claim: signed out.
 */
export function authForClaim(url: string, body?: BodyInit | null): { authorization: string } | Record<string, never> {
  let claim = new URL(url, "http://localhost").searchParams.get("owner") ?? undefined;
  if (!claim && typeof body === "string") {
    try { const o = JSON.parse(body) as { owner?: unknown }; if (typeof o?.owner === "string") claim = o.owner; } catch { /* not JSON */ }
  }
  const k = claim ? claimKey(claim) : undefined;
  return k ? authAs(k) : {};
}
