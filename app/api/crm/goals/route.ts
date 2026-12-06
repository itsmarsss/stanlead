export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { listGoals } from "@/lib/goals";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// GET ?owner=… → { runs: GoalRun[] } (D57): every run she started (web app or chat), newest first,
// her linked identities' runs included. The People page's Goals tab.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerKeyForClaim(new URL(req.url).searchParams.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  return withCors(req, Response.json({ runs: listGoals(owner) }));
}

export const OPTIONS = preflight;
