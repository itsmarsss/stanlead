// Phone numbers and one-time codes for phone login (D65). Pure: no I/O, no clock.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_DIGITS = 6;
export const CODE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;
export const RESEND_AFTER_MS = 30_000;
export const SENDS_PER_HOUR = 5;

/**
 * E.164 ("+15550100123") from what she typed, or undefined. Without a leading +, ten digits are a
 * +1 number (the default country) and eleven starting with 1 are too; anything else needs its +.
 */
export function normalizePhone(raw: string): string | undefined {
  const s = raw.trim();
  if (!s || s.length > 32 || !/^\+?[\d\s().-]+$/.test(s)) return undefined;
  const d = s.replace(/\D/g, "");
  if (s.startsWith("+")) return d.length >= 8 && d.length <= 15 && d[0] !== "0" ? `+${d}` : undefined;
  if (d.length === 10 && d[0] !== "0" && d[0] !== "1") return `+1${d}`;
  if (d.length === 11 && d[0] === "1") return `+${d}`;
  return undefined;
}

/** "+1 •••• 0123": enough to recognise her own number, never the whole of it. */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, "");
  const cc = d.length > 10 ? d.slice(0, d.length - 10) : "";
  return `${cc ? `+${cc} ` : ""}•••• ${d.slice(-4)}`;
}

/** A uniformly random 6-digit code (leading zeros kept). */
export const newCode = () => String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0");

export const newSalt = () => randomBytes(16).toString("hex");

/** The stored form of a code: HMAC-SHA256 under the server's pepper, bound to the phone and a per-code salt. */
export function hashCode(pepper: string, phone: string, salt: string, code: string): string {
  return createHmac("sha256", pepper).update(`${phone}\n${salt}\n${code}`).digest("hex");
}

/** Constant-time equality of two hex digests. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

export const looksLikeCode = (s: string) => new RegExp(`^\\d{${CODE_DIGITS}}$`).test(s);
