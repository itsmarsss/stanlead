export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { CrmPatchBody, forgetPeople, updatePerson } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

type Ctx = { params: Promise<{ personKey: string }> };

// PATCH /api/crm/people/:personKey { owner, note?, tags?, closeness?, wantToMeet?, contacted? } →
// { ok, person } (D57: the People page's inline edits; null clears a field). 404 when not hers.
export async function PATCH(req: Request, { params }: Ctx) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, CrmPatchBody);
  if ("res" in body) return withCors(req, body.res);
  const { owner: claim, ...patch } = body.data;
  const owner = ownerKeyForClaim(claim);
  if (!owner) return withCors(req, badOwner());
  const person = updatePerson(owner, decodeURIComponent((await params).personKey), patch);
  if (!person) return withCors(req, Response.json({ error: "Person not found" }, { status: 404 }));
  return withCors(req, Response.json({ ok: true, person }));
}

// DELETE /api/crm/people/:personKey?owner=… forgets one person, with their receipts and nudges (D51).
export async function DELETE(req: Request, { params }: Ctx) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerKeyForClaim(new URL(req.url).searchParams.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  const { personKey } = await params;
  forgetPeople(owner, decodeURIComponent(personKey));
  return withCors(req, Response.json({ ok: true }));
}

export const OPTIONS = preflight;
