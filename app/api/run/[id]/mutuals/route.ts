export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { guard } from "@/lib/http";
import { mutualsRoute } from "@/lib/boosters";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { MutualsBody } from "@/lib/schemas";

// POST { dId, image } (#30): a screenshot of D's mutuals as a data URL (≤ 4 MB). One vision call
// reads the names; the image is never written to disk or cached, and is dropped once this
// returns (D29). 404 unknown run or target, 409 while ranking, 502 unreadable, 503 no vision model.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "llm", 6 * 1024 * 1024);
  if (limited) return limited;
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, MutualsBody);
  if ("res" in body) return body.res;
  const r = await mutualsRoute(h, body.data, req.signal);
  return Response.json(r.body, { status: r.status });
}
