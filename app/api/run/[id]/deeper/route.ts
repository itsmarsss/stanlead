export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { guard, limitStream } from "@/lib/http";
import { getRun } from "@/lib/registry";
import { canStartDeeper, deeper } from "@/lib/runner";
import { DeeperBody } from "@/lib/schemas";
import { sseFrom } from "@/lib/sse";

// POST {} or { dId } runs the go-deeper pass (D50) on a ready or completed run (SSE): deeper.started,
// ring-2 people as person.near / edge.added (via, depth 2), a re-rank when the top paths change,
// then deeper.done, which ends the stream. 404 unknown run or target, 409 while busy.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "paths");
  if (limited) return limited;
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, DeeperBody);
  if ("res" in body) return body.res;
  const { dId } = body.data;
  if (dId && !h.snap.targets.some(t => t.person.id === dId)) return notFound("dId");
  if (!canStartDeeper(h)) return Response.json({ error: `Can't look further while the run is ${h.snap.status}` }, { status: 409 });
  return limitStream(req, () => {
    const after = h.lastSeq;      // subscribe from here: the pass emits synchronously
    void deeper(h, { dId });
    return sseFrom(h, after, req.signal, "deeper.done");
  });
}
