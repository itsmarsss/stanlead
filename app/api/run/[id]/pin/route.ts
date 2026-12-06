export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { pinRun } from "@/lib/db";
import { isTeam } from "@/lib/http";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { PinBody } from "@/lib/schemas";

// POST { label } pins a completed run as a demo (07 § Pinning demo runs). A label names one
// run: pinning moves it off any run that had it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // On the public host anyone could re-point /?demo=<label> at their own run: production needs
  // the team (x-bridge-team: TEAM_SECRET, or an IP in RATE_LIMIT_ALLOW_IPS).
  if (process.env.NODE_ENV === "production" && !isTeam(req)) return Response.json({ error: "Pinning needs the team secret (x-bridge-team header)" }, { status: 403 });
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, PinBody);
  if ("res" in body) return body.res;
  if (h.snap.status !== "completed") return Response.json({ error: `Only a completed run can be pinned (this one is ${h.snap.status})` }, { status: 409 });
  if (h.snap.sourceRunId) return Response.json({ error: `This run is a replay; pin its source ${h.snap.sourceRunId}` }, { status: 409 });
  pinRun(h.snap.id, body.data.label);
  return Response.json({ ok: true });
}
