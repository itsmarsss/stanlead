export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { meBody, sessionFrom, signIn } from "@/lib/auth/session";
import { preflight, withCors } from "@/lib/crm-http";

// GET → { signedIn: true, owner, phone (masked), name?, links, … } or 401 { error: "sign_in" }
// (D65, D67): who the cookie or the extension's bearer token is. `links` are the links on her phone
// identity (a run's `links`), `name` her own name (a run's `name`).
export async function GET(req: Request) {
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  return withCors(req, Response.json(meBody(s), { headers: { "Cache-Control": "no-store" } }));
}

export const OPTIONS = preflight;
