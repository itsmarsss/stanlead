export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { CrmImportBody, importConnections } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// POST { owner, people: { name, headline?, url }[] (≤ 200), source: "linkedin" }: a batch of the
// user's own LinkedIn connections, read in her own browser by Sync my connections (D54) →
// { ok, saved, added, merged }. Each is merged by profile url first, closeness 1, labelled
// "your LinkedIn connection". The server never requests linkedin.com.
export async function POST(req: Request) {
  const limited = guard(req, "crm", 256 * 1024);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, CrmImportBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  return withCors(req, Response.json({ ok: true, ...importConnections(owner, body.data.people) }));
}

export const OPTIONS = preflight;
