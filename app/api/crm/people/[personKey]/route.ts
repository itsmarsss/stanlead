export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { forgetPeople } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// DELETE /api/crm/people/:personKey?owner=… forgets one person, with their receipts and nudges (D51).
export async function DELETE(req: Request, { params }: { params: Promise<{ personKey: string }> }) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerKeyForClaim(new URL(req.url).searchParams.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  const { personKey } = await params;
  forgetPeople(owner, decodeURIComponent(personKey));
  return withCors(req, Response.json({ ok: true }));
}

export const OPTIONS = preflight;
