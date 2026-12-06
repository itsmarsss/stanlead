export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { CrmScoutBody } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { scout, SCOUT_DEFAULT_LIMIT, type ScoutEvent } from "@/lib/crm-scout";
import { guard, limitStream } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";
import { sseWork } from "@/lib/sse";

// POST { owner, limit? } refreshes saved people from the open web and streams scout.page,
// scout.update, scout.nudge, then scout.done (SSE, D51). SCOUT_BUDGET_MS; closing the stream stops it.
// Rate-limited like a run: it searches, reads pages and calls the model.
export async function POST(req: Request) {
  const limited = guard(req, "run");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, CrmScoutBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  const limit = body.data.limit ?? SCOUT_DEFAULT_LIMIT;
  return withCors(req, limitStream(req, () => sseWork<ScoutEvent>(req.signal, (emit, signal) => scout(owner, { limit, signal, emit }))));
}

export const OPTIONS = preflight;
