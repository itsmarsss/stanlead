export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { clearCookie, endSession } from "@/lib/auth/session";
import { preflight, withCors } from "@/lib/crm-http";

// POST → { ok } and the cookie cleared; the session row (the cookie's or the extension's bearer
// token's) is deleted (D65, D67).
export async function POST(req: Request) {
  endSession(req);
  return withCors(req, Response.json({ ok: true }, { headers: { "Set-Cookie": clearCookie(req), "Cache-Control": "no-store" } }));
}

export const OPTIONS = preflight;
