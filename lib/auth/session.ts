// Signed-in browsers and extensions (D65, D67). A session is a random token: in an HttpOnly cookie
// for the web app, or sent as `Authorization: Bearer …` by the extension. The database keeps only
// its SHA-256. Her owner key is her phone's Text StanLead key (ownerKeyFor({ handle })), so texting
// StanLead and signing in are one network. The phone is the only identity (D67): ownerFrom is the
// one place routes turn a request into an owner, and without a session there is none.
import { createHash, randomBytes } from "node:crypto";
import { canonicalOwner, deleteSession, getSession, markPhoneVerified, putSession, sameOwner, touchSession } from "../db";
import { handleKey } from "../memory";
import { identities, makeCanonical, profileOf } from "../owners";
import { maskPhone } from "./phone";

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

/** The bearer token the extension sends (D67), else undefined. */
function bearer(req: Request): string | undefined {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return m?.[1];
}

/** The request's live session (cookie or bearer), its owner resolved through D57 aliases; undefined when signed out or expired. */
export function sessionFrom(req: Request, now = Date.now()): Session | undefined {
  const token = bearer(req) ?? cookieValue(req, SESSION_COOKIE);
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

/** The owner key a personal route acts for: the session's, or undefined when signed out (D67). */
export const ownerFrom = (req: Request): string | undefined => sessionFrom(req)?.ownerKey;

/** What a personal route answers when no one is signed in (D67): the client sends her to /login. */
export const signIn = () => Response.json({ error: "sign_in" }, { status: 401 });

/** Set-Cookie for a new session: HttpOnly, SameSite=Lax, Secure on https or in production. */
export function sessionCookie(req: Request, token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure(req) ? "; Secure" : ""}`;
}

export const clearCookie = (req: Request) => `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(req) ? "; Secure" : ""}`;

const secure = (req: Request) => process.env.NODE_ENV === "production" || new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

/** True when the request is signed in as this run's owner (D67): only then does a tap write her memory. */
export const ownsRun = (req: Request, runOwner: string | undefined): boolean => sameOwner(ownerFrom(req), runOwner);

/** Who she is, as /api/auth/me, verify and profile answer it (D67): her owner key, masked phone, name and links. */
export function meBody(s: Pick<Session, "phone" | "ownerKey">) {
  const ids = identities(s.ownerKey), prof = profileOf(s.ownerKey), masked = maskPhone(s.phone);
  return {
    signedIn: true as const, owner: ids.canonical, ownerKey: ids.canonical, phone: masked, masked,
    ...(prof.name ? { name: prof.name } : {}), links: prof.links, aliases: ids.aliases,
  };
}
