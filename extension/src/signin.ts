// Phone sign-in's words (pure, tested): what she typed, and what to say when it doesn't work.
import { HttpError, type PhoneStart } from "./api";

/** Seconds before "Resend code" works again. */
export const RESEND_S = 30;

/** Her number as she typed it, trimmed; null if it can't be a phone number. */
export function cleanPhone(raw: string): string | null {
  const t = raw.trim();
  const d = t.replace(/\D/g, "");
  if (!/^\+?[\d\s().-]+$/.test(t) || d.length < 7 || d.length > 15) return null;
  return t;
}

/** Seconds to wait before resending: the server's resendAfterMs when it says, else RESEND_S. */
export function resendSeconds(sent: PhoneStart): number {
  const ms = Number(sent.resendAfterMs);
  return Number.isFinite(ms) && ms > 0 ? Math.min(600, Math.ceil(ms / 1000)) : RESEND_S;
}

/** The code a dev server sends back (as `code` or `devCode`), digits only; "" on a real server. */
export const devCodeOf = (sent: PhoneStart) => cleanCode(String(sent.code ?? sent.devCode ?? ""));

/** The code: digits only (paste-friendly: "123 456", "123-456"). */
export const cleanCode = (raw: string) => raw.replace(/\D/g, "").slice(0, 6);

const KNOWN: Record<string, string> = {
  bad_code: "That code didn't work. Check it, or send a new one.",
  invalid_code: "That code didn't work. Check it, or send a new one.",
  wrong_code: "That code didn't work. Check it, or send a new one.",
  expired: "That code expired. Send a new one.",
  code_expired: "That code expired. Send a new one.",
  bad_phone: "That doesn't look like a mobile number. Include your country code.",
  invalid_phone: "That doesn't look like a mobile number. Include your country code.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  too_many: "Too many tries. Wait a minute and try again.",
};

/** What the sign-in screen says for a failed start or verify. */
export function signInError(err: unknown, base: string): string {
  if (err instanceof HttpError) {
    if (KNOWN[err.message]) return KNOWN[err.message];
    if (err.status === 429) return KNOWN.rate_limited;
    if (/^HTTP \d+$/.test(err.message)) return `StanLead couldn't sign you in (${err.message}). Try again.`;
    return err.message.replace(/_/g, " ");
  }
  if (err instanceof TypeError) return `Can't reach StanLead at ${base}. Is it running?`;
  return (err as Error)?.message || "Something went wrong. Try again.";
}
