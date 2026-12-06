export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { runTargets } from "@/lib/boosters";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// GET ?owner=… → { runs: [{ runId, goal, status, createdAt, targets: [{ dId, name, org?, linkedinUrl? }] }] }:
// the owner's 3 newest runs and their targets, for "Check mutuals for my targets" (D54).
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerKeyForClaim(new URL(req.url).searchParams.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  return withCors(req, Response.json({ runs: runTargets(owner) }));
}

export const OPTIONS = preflight;
