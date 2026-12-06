export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { clearCookie, endSession } from "@/lib/auth/session";

// POST → { ok } and the cookie cleared; the session row is deleted (D65).
export async function POST(req: Request) {
  endSession(req);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearCookie(req), "Cache-Control": "no-store" } });
}
