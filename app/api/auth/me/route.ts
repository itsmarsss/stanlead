export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { maskPhone } from "@/lib/auth/phone";
import { sessionFrom, signIn } from "@/lib/auth/session";
import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { identities, profileOf, setOwnerName } from "@/lib/owners";

const headers = { "Cache-Control": "no-store" };

function me(req: Request) {
  const s = sessionFrom(req);
  if (!s) return Response.json({ signedIn: false }, { headers });
  const ids = identities(s.ownerKey), prof = profileOf(s.ownerKey);
  return Response.json({
    signedIn: true, phone: s.phone, masked: maskPhone(s.phone), ownerKey: ids.canonical, aliases: ids.aliases,
    links: prof.links, ...(prof.name ? { name: prof.name } : {}),
  }, { headers });
}

// GET → { signedIn: false } or { signedIn: true, phone, masked, ownerKey, aliases, links, name? }
// (D65, D67): who the cookie or the extension's bearer token is. `links` are the links on her phone
// identity (a run's `links`), `name` her own name (a run's `name`).
export async function GET(req: Request) {
  return withCors(req, me(req));
}

const Patch = z.object({ name: z.string().trim().max(100).nullable() }).strict();

// PATCH { name } → the GET body: sets (or, with null or "", clears) her name. 401 signed out.
export async function PATCH(req: Request) {
  const limited = guard(req, "crm", 1024);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, Patch);
  if ("res" in body) return withCors(req, body.res);
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  setOwnerName(s.ownerKey, body.data.name ?? undefined);
  return withCors(req, me(req));
}

export const OPTIONS = preflight;
