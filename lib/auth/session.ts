// Signed-in browsers (D65). A session is a random token in an HttpOnly cookie; the database keeps
// only its SHA-256. Her owner key is her phone's Text StanLead key (ownerKeyFor({ handle })), so
// texting StanLead and signing in on the web are one network. ownerFrom is the one place routes
// turn a request into an owner: the session's when there is one (a different claimed owner is
// ignored), else the old typed claim (D51/D57) so the demo works without signing in.
import { createHash, randomBytes } from "node:crypto";
import { canonicalOwner, deleteSession, getSession, markPhoneVerified, phoneVerified, putSession, touchSession } from "../db";
import { claimKey, handleKey } from "../memory";
import { makeCanonical } from "../owners";

export const SESSION_COOKIE = "stanlead_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;
const TOUCH_EVERY_MS = 60_000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type Session = { phone: string; ownerKey: string; tokenHash: string };

/** The phone's own owner key ("sms:+15550100123"), before alias resolution. */
export const phoneKey = (phone: string) => handleKey(phone)!;

/**
 * Signs her in: the phone is marked verified and becomes the canonical key of her network (a link
 * she had made it an alias of becomes an alias of it, its data merged in). Returns the cookie token.
 */
export function createSession(phone: string, now = Date.now()): { token: string; merged: number } {
  const key = phoneKey(phone);
  markPhoneVerified(phone, now);
  const { merged } = makeCanonical(key, now);
  const token = randomBytes(32).toString("base64url");
  putSession({ tokenHash: sha256(token), ownerKey: key, phone, createdAt: now, lastSeen: now });
  return { token, merged };
}

function cookieValue(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** The request's live session, its owner resolved through D57 aliases; undefined when signed out or expired. */
export function sessionFrom(req: Request, now = Date.now()): Session | undefined {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token || token.length > 200) return undefined;
  const tokenHash = sha256(token);
  const s = getSession(tokenHash);
  if (!s) return undefined;
  if (now - s.lastSeen > SESSION_TTL_MS) { deleteSession(tokenHash); return undefined; }
  if (now - s.lastSeen > TOUCH_EVERY_MS) touchSession(tokenHash, now);
  return { phone: s.phone, ownerKey: canonicalOwner(s.ownerKey), tokenHash };
}

export function endSession(req: Request): void {
  const s = sessionFrom(req);
  if (s) deleteSession(s.tokenHash);
}

/**
 * The owner key a route acts for. Signed in: always the session's, whatever `claimed` says.
 * Signed out: the typed claim, except a phone that has signed in once (only its session reads it).
 */
export function ownerFrom(req: Request, claimed: string | null | undefined): string | undefined {
  const s = sessionFrom(req);
  if (s) return s.ownerKey;
  const k = claimKey(claimed ?? "");
  if (!k) return undefined;
  if (k.startsWith("sms:+") && phoneVerified(k.slice(4))) return undefined;
  return canonicalOwner(k);
}

/** Set-Cookie for a new session: HttpOnly, SameSite=Lax, Secure on https or in production. */
export function sessionCookie(req: Request, token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure(req) ? "; Secure" : ""}`;
}

export const clearCookie = (req: Request) => `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(req) ? "; Secure" : ""}`;

const secure = (req: Request) => process.env.NODE_ENV === "production" || new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
