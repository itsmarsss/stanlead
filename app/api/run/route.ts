export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { ownerFrom } from "@/lib/auth/session";
import { guard, limitStream } from "@/lib/http";
import { fillProfile, profileOf } from "@/lib/owners";
import { startOrReplay } from "@/lib/runner";
import { RunRequest } from "@/lib/schemas";
import { sseFrom } from "@/lib/sse";

// POST { profile, goal, mode? } starts a run and streams phase 1 (SSE). The run isn't tied to
// this response: if the client disconnects, it keeps going (re-attach with GET …/events).
// Signed in (D67), a profile without a name or links gets hers (the name and links on her phone
// identity), and the run's network memory is her session's. Signed out, a run still works (the
// demo) but has no owner: it reads and writes no one's network, whatever link its profile names.
export async function POST(req: Request) {
  const limited = guard(req, "run");
  if (limited) return limited;
  const owner = ownerFrom(req);
  const schema = owner ? z.preprocess(raw => fillProfile(raw, profileOf(owner)), RunRequest) : RunRequest;
  const body = await parseBody(req, schema);
  if ("res" in body) return body.res;
  const handle = await startOrReplay(body.data, owner);
  if (!handle) return Response.json({ error: "No cached run to replay" }, { status: 404 });
  return limitStream(req, () => sseFrom(handle, -1, req.signal, "research.done"));
}
