export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { INGEST_BODY_BYTES, LiIngestBody, refreshRuns } from "@/lib/li-graph";
import { ingest } from "@/lib/li-store";
import { ownerKeyForClaim } from "@/lib/memory";
import "@/lib/runner";   // registers the SQLite run loader

// POST { owner, people: { url, name, headline?, org?, location?, degree: 1|2|3 }[] (≤ 200),
// links?: { a, b? | bName?, via: "shared" | "connection" }[] (≤ 1,000), jobId? } (D56): what her
// browser read on her own LinkedIn (a people search with the 2nd- or 3rd-degree filter). A shared
// link says LinkedIn named b, her 1st-degree connection, among a's mutual connections. Stored for
// her only; her live runs' targets get any new bridges at once. → { ok, people, links, newLinks, runs }.
// The server never requests linkedin.com.
export async function POST(req: Request) {
  const limited = guard(req, "crm", INGEST_BODY_BYTES);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, LiIngestBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  const r = ingest(owner, body.data);
  const runs = r.people || r.links ? refreshRuns(owner) : [];
  return withCors(req, Response.json({ ok: true, ...r, runs: runs.filter(x => x.tapped).length }));
}

export const OPTIONS = preflight;
