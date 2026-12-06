export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { lookup } from "@/lib/li-store";
import { ownerKeyForClaim } from "@/lib/memory";

// GET ?owner=…&q=… (name or org words) or &url=… (a linkedin.com/in/ profile) (D56) →
// { people: [{ name, url, headline?, org?, location?, degree, bridges: [{ name, url?, headline? }], seenAt }] }:
// her LinkedIn graph, closest degree first, ≤ 25. Bridges are her 1st-degree connections LinkedIn
// showed as connected to a 2nd-degree person. Her own data, only for her.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const sp = new URL(req.url).searchParams;
  const owner = ownerKeyForClaim(sp.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  const q = (sp.get("q") ?? "").slice(0, 200), url = (sp.get("url") ?? "").slice(0, 2000);
  if (!q.trim() && !url.trim()) return withCors(req, Response.json({ error: "Send q (a name or org) or url" }, { status: 400 }));
  return withCors(req, Response.json({ people: lookup(owner, { q, url }) }));
}

export const OPTIONS = preflight;
