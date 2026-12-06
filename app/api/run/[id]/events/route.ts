export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound } from "@/lib/apiUtil";
import { limitStream } from "@/lib/http";
import { getRun } from "@/lib/registry";
import { endEventFor, isActive } from "@/lib/runner";
import { sseFrom, sseList } from "@/lib/sse";

// GET ?after=N re-attaches after a dropped connection: every event with seq > N, then live
// events until the current phase ends. A run with nothing running gets the list and a close.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const raw = new URL(req.url).searchParams.get("after") ?? "-1";
  const after = Number(raw);
  if (!Number.isInteger(after) || after < -1) return Response.json({ error: "after must be an integer >= -1" }, { status: 400 });
  if (!isActive(h)) return sseList(h.events.filter(e => e.seq > after));
  return limitStream(req, () => sseFrom(h, after, req.signal, endEventFor(h)));
}
