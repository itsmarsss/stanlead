export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { maskPhone } from "@/lib/auth/phone";
import { sessionFrom } from "@/lib/auth/session";
import { identities } from "@/lib/owners";

// GET → { signedIn: false } or { signedIn: true, phone, masked, ownerKey, aliases } (D65). `phone`
// (E.164) is what the page sends as its `owner`; the server reads the cookie either way.
export async function GET(req: Request) {
  const s = sessionFrom(req);
  const headers = { "Cache-Control": "no-store" };
  if (!s) return Response.json({ signedIn: false }, { headers });
  const ids = identities(s.ownerKey);
  return Response.json({ signedIn: true, phone: s.phone, masked: maskPhone(s.phone), ownerKey: ids.canonical, aliases: ids.aliases }, { headers });
}
