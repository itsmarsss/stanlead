export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { CrmSaveBody, savePerson } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// POST { owner, person, closeness?, wantToMeet?, note?, tags? } saves one person from the page the
// user is on (the Save extension, D51) → { ok, personKey, merged }.
export async function POST(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, CrmSaveBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  return withCors(req, Response.json({ ok: true, ...savePerson(owner, body.data) }));
}

export const OPTIONS = preflight;
