export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { forgetPeople, listPeople } from "@/lib/crm";
import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerFrom, signIn } from "@/lib/auth/session";

// GET → { people: CrmPerson[] } (D51).
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerFrom(req);
  if (!owner) return withCors(req, signIn());
  return withCors(req, Response.json({ people: listPeople(owner) }));
}

// DELETE ?all=1 forgets everyone (the explicit all=1 so a bare DELETE can't wipe a CRM).
export async function DELETE(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerFrom(req);
  if (!owner) return withCors(req, signIn());
  if (new URL(req.url).searchParams.get("all") !== "1") return withCors(req, Response.json({ error: "Add all=1 to forget everyone" }, { status: 400 }));
  forgetPeople(owner);
  return withCors(req, Response.json({ ok: true }));
}

export const OPTIONS = preflight;
