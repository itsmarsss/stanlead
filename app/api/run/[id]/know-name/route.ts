export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { ownsRun } from "@/lib/auth/session";
import { guard } from "@/lib/http";
import { knowNameRoute } from "@/lib/boosters";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { KnowNameBody } from "@/lib/schemas";

// POST { dId, name } (#29): "Know anyone at {org}?". Adds and taps the person only when a search
// result proves they work at the target's org; otherwise { ok: false, reason }. 404 for an
// unknown run or target, 409 while ranking. Remembered in her network only from her session (D67).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "llm");
  if (limited) return limited;
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, KnowNameBody);
  if ("res" in body) return body.res;
  const r = await knowNameRoute(h, body.data, req.signal, { remember: ownsRun(req, h.snap.ownerKey) });
  return Response.json(r.body, { status: r.status });
}
