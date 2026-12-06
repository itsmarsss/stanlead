export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { guard, limitStream } from "@/lib/http";
import { getRun } from "@/lib/registry";
import { canStartPhase2, phase2 } from "@/lib/runner";
import { PathsBody } from "@/lib/schemas";
import { sseFrom } from "@/lib/sse";

// POST { focusD? } runs phase 2 (SSE): stops research if it's still running, then ranks and
// writes. The stream starts from the current cursor, so nothing phase 2 emits is missed.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "paths");
  if (limited) return limited;
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, PathsBody);
  if ("res" in body) return body.res;
  const { focusD } = body.data;
  if (focusD && !h.snap.people[focusD]) return notFound("focusD");
  if (!canStartPhase2(h)) return Response.json({ error: `Can't find paths while the run is ${h.snap.status}` }, { status: 409 });
  return limitStream(req, () => {
    const after = h.lastSeq;      // subscribe from here: phase2 may emit synchronously
    void phase2(h, { focusD });
    return sseFrom(h, after, req.signal, "run.completed");
  });
}
