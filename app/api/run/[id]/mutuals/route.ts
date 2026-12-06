export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { linkedInMutualsRoute, mutualsRoute } from "@/lib/boosters";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { LinkedInMutualsBody, MutualsBody } from "@/lib/schemas";

// Two bodies, both A's own data (D29):
// - { dId, image } (#30): a screenshot of D's mutuals as a data URL (≤ 4 MB). One vision call
//   reads the names; the image is never written to disk or cached, and is dropped once this
//   returns. 404 unknown run or target, 409 while ranking, 502 unreadable, 503 no vision model.
// - { owner, dId, profileUrl?, mutuals: { name, headline?, url }[] } (D54): the mutuals LinkedIn
//   showed in the owner's own browser (the extension's "Check mutuals"). Each becomes a labelled
//   B–D edge, a CRM connection and a tap. 403 when the run isn't the owner's. The server never
//   requests linkedin.com. CORS for the extension, like the CRM routes.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "llm", 6 * 1024 * 1024);
  if (limited) return withCors(req, limited);
  const h = getRun((await params).id);
  if (!h) return withCors(req, notFound("Run"));
  const raw = await req.clone().json().catch(() => null) as Record<string, unknown> | null;
  if (raw && typeof raw === "object" && "mutuals" in raw) {
    const body = await parseBody(req, LinkedInMutualsBody);
    if ("res" in body) return withCors(req, body.res);
    const owner = ownerKeyForClaim(body.data.owner);
    if (!owner) return withCors(req, badOwner());
    const r = linkedInMutualsRoute(h, owner, body.data);
    return withCors(req, Response.json(r.body, { status: r.status }));
  }
  const body = await parseBody(req, MutualsBody);
  if ("res" in body) return body.res;
  const r = await mutualsRoute(h, body.data, req.signal);
  return Response.json(r.body, { status: r.status });
}

export const OPTIONS = preflight;
