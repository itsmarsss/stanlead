export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { issueCode } from "@/lib/auth/otp";
import { maskPhone, normalizePhone } from "@/lib/auth/phone";
import { sendCode } from "@/lib/auth/sms";
import { getEnv } from "@/lib/env";
import { preflight, withCors } from "@/lib/crm-http";
import { clientIp, guard, isTeam, takeToken } from "@/lib/http";

const Body = z.object({ phone: z.string().min(1).max(32) }).strict();

// Codes asked for per minute from one IP, on top of the per-phone limits in lib/auth/otp.ts.
const STARTS_PER_IP_MIN = 5;

// POST { phone } → { ok, masked: "+1 •••• 0123", phone (the same), expiresAt, resendAfterMs } and texts
// her a 6-digit code (D65). With ALLOW_MOCK=1 outside production it also carries `code` (and `devCode`). CORS for
// the extension's sign-in (D67).
export async function POST(req: Request) {
  return withCors(req, start(req));
}

async function start(req: Request): Promise<Response> {
  const limited = guard(req, "sms", 1024);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if ("res" in body) return body.res;
  const phone = normalizePhone(body.data.phone);
  if (!phone) return Response.json({ error: "Enter a mobile number with its country code, like +1 555 010 0123." }, { status: 400 });
  if (!isTeam(req) && !takeToken(`otp-start:${clientIp(req)}`, STARTS_PER_IP_MIN)) {
    return Response.json({ error: "Too many codes from your network. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const issued = issueCode(phone);
  if (!issued.ok) {
    const secs = Math.max(1, Math.ceil(issued.retryAfterMs / 1000));
    return Response.json({ error: issued.error, retryAfterMs: issued.retryAfterMs }, { status: 429, headers: { "Retry-After": String(secs) } });
  }
  try {
    await sendCode(phone, issued.code);
  } catch (err) {
    console.error("[auth] code send failed:", (err as Error).message);
    return Response.json({ error: "StanLead couldn't text that number. Check it and try again." }, { status: 502 });
  }
  const dev = getEnv().ALLOW_MOCK && process.env.NODE_ENV !== "production";
  const masked = maskPhone(phone);
  return Response.json({ ok: true, masked, phone: masked, expiresAt: issued.expiresAt, resendAfterMs: 30_000, ...(dev ? { code: issued.code, devCode: issued.code } : {}) });
}

export const OPTIONS = preflight;
