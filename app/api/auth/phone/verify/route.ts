export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { checkCode } from "@/lib/auth/otp";
import { maskPhone, normalizePhone } from "@/lib/auth/phone";
import { createSession, sessionCookie } from "@/lib/auth/session";
import { preflight, withCors } from "@/lib/crm-http";
import { clientIp, guard, isTeam, takeToken } from "@/lib/http";

const Body = z.object({ phone: z.string().min(1).max(32), code: z.string().min(1).max(12), client: z.literal("extension").optional() }).strict();

// Guesses per minute from one IP across all phones (each code also allows only 5).
const VERIFY_PER_IP_MIN = 20;

// POST { phone, code, client? } → { ok, phone, merged } and the session cookie (D65). Her owner key
// is her phone's Text StanLead key, made the canonical key of her network. With client: "extension"
// (D67) there is no cookie: the body carries `token`, which the extension keeps in
// chrome.storage.local and sends as `Authorization: Bearer …` (the server keeps only its hash).
export async function POST(req: Request) {
  return withCors(req, verify(req));
}

async function verify(req: Request): Promise<Response> {
  const limited = guard(req, "crm", 1024);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if ("res" in body) return body.res;
  const phone = normalizePhone(body.data.phone);
  if (!phone) return Response.json({ error: "Enter a mobile number with its country code." }, { status: 400 });
  if (!isTeam(req) && !takeToken(`otp-verify:${clientIp(req)}`, VERIFY_PER_IP_MIN)) {
    return Response.json({ error: "Too many tries from your network. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const r = checkCode(phone, body.data.code);
  if (!r.ok) return Response.json({ error: r.error }, { status: 401 });
  const { token, merged } = createSession(phone);
  if (body.data.client === "extension") return Response.json({ ok: true, phone: maskPhone(phone), merged, token }, { headers: { "Cache-Control": "no-store" } });
  return Response.json({ ok: true, phone: maskPhone(phone), merged }, { headers: { "Set-Cookie": sessionCookie(req, token), "Cache-Control": "no-store" } });
}

export const OPTIONS = preflight;
