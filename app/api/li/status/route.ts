export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { status } from "@/lib/li-graph";
import { ownerFrom, signIn } from "@/lib/auth/session";

// GET ?owner=… (D56) → { people: { 1, 2, 3 }, links, lastSync?, lastIndex?, queued, running,
// jobs: JobView[] (waiting or running), recent: JobView[] (last 5 finished) }. A JobView carries
// its state, pages of maxPages, people found and a label ("Indexing your network around Shopify:
// 3 of 5 pages"). The web app polls this while her extension works.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerFrom(req);
  if (!owner) return withCors(req, signIn());
  return withCors(req, Response.json(status(owner)));
}

export const OPTIONS = preflight;
