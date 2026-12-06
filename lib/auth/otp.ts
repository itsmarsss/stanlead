// One-time login codes (D65): issue (with the per-phone limits) and check (expiry, 5 tries,
// constant-time). Only a salted HMAC of a code is stored; the clear code goes to the SMS and,
// in local dev with ALLOW_MOCK=1, back to the caller.
import { randomBytes } from "node:crypto";
import { bumpOtpAttempts, burnOtp, getOtp, putOtp } from "../db";
import { getEnv } from "../env";
import { CODE_TTL_MS, hashCode, looksLikeCode, MAX_ATTEMPTS, newCode, newSalt, RESEND_AFTER_MS, sameHash, SENDS_PER_HOUR } from "./phone";

const HOUR = 60 * 60_000;

// AUTH_SECRET, else one random pepper per server process (a restart then voids codes in flight).
const g = globalThis as { __authPepper?: string };
const pepper = () => getEnv().AUTH_SECRET ?? (g.__authPepper ??= randomBytes(32).toString("hex"));

export type Issued = { ok: true; code: string; expiresAt: number } | { ok: false; error: string; retryAfterMs: number };

/** A fresh code for this phone, replacing any live one, unless she asked too recently or too often. */
export function issueCode(phone: string, now = Date.now()): Issued {
  const prev = getOtp(phone);
  const fresh = !prev || now - prev.windowStart >= HOUR;
  const sends = fresh ? 0 : prev.sends;
  if (prev && now - prev.sentAt < RESEND_AFTER_MS) {
    return { ok: false, error: "A code was just sent. Wait a few seconds before asking for another.", retryAfterMs: RESEND_AFTER_MS - (now - prev.sentAt) };
  }
  if (sends >= SENDS_PER_HOUR) {
    return { ok: false, error: "Too many codes for this number. Try again in an hour.", retryAfterMs: HOUR - (now - prev!.windowStart) };
  }
  const code = newCode(), salt = newSalt();
  putOtp({
    phone, codeHash: hashCode(pepper(), phone, salt, code), salt, expiresAt: now + CODE_TTL_MS, attempts: 0, sentAt: now,
    windowStart: fresh ? now : prev!.windowStart, sends: sends + 1,
  });
  return { ok: true, code, expiresAt: now + CODE_TTL_MS };
}

export type Checked = { ok: true } | { ok: false; error: string };

/** True once per issued code: a right code is used up, and 5 wrong ones burn it. */
export function checkCode(phone: string, code: string, now = Date.now()): Checked {
  const row = getOtp(phone);
  if (!row || !row.codeHash || now > row.expiresAt) return { ok: false, error: "That code has expired. Send a new one." };
  if (row.attempts >= MAX_ATTEMPTS) { burnOtp(phone); return { ok: false, error: "Too many tries. Send a new code." }; }
  const given = code.trim();
  if (looksLikeCode(given) && sameHash(hashCode(pepper(), phone, row.salt, given), row.codeHash)) {
    burnOtp(phone);
    return { ok: true };
  }
  const n = bumpOtpAttempts(phone);
  if (n >= MAX_ATTEMPTS) { burnOtp(phone); return { ok: false, error: "Too many tries. Send a new code." }; }
  const left = MAX_ATTEMPTS - n;
  return { ok: false, error: `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` };
}
