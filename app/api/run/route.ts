export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { sessionFrom } from "@/lib/auth/session";
import { guard, limitStream } from "@/lib/http";
import { startOrReplay } from "@/lib/runner";
import { RunRequest } from "@/lib/schemas";
import { sseFrom } from "@/lib/sse";

// POST { profile, goal, mode? } starts a run and streams phase 1 (SSE). The run isn't tied to
// this response: if the client disconnects, it keeps going (re-attach with GET …/events).
export async function POST(req: Request) {
  const limited = guard(req, "run");
  if (limited) return limited;
  const body = await parseBody(req, RunRequest);
  if ("res" in body) return body.res;
  // Signed in (D65), the run's network memory is her session's, not her profile's first link.
  const handle = await startOrReplay(body.data, sessionFrom(req)?.ownerKey);
  if (!handle) return Response.json({ error: "No cached run to replay" }, { status: 404 });
  return limitStream(req, () => sseFrom(handle, -1, req.signal, "research.done"));
}
