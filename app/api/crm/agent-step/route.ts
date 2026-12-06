export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { AGENT_BODY_BYTES, AgentStepBody, agentStep } from "@/lib/crm-agent";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard, publicUrlBlockReason } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// POST { owner, mission, task, observation | search, history, step? }: one Smart Scout step (D53).
// `observation`: the page the user's own Chrome shows (the server never requests it). `search`: a
// query StanLead runs through its own search provider (lib/search.ts), shown to the model as a
// results page. → { action, kept, dropped, page? }: the next action; when the model recorded,
// which findings passed the checks and were stored (kept) and which were thrown out (dropped, with
// why); and for a search, the results page (page) whose links the extension may open.
export async function POST(req: Request) {
  const limited = guard(req, "crm", AGENT_BODY_BYTES);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, AgentStepBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  const blocked = body.data.observation ? await publicUrlBlockReason(body.data.observation.url) : null;
  if (blocked) return withCors(req, Response.json({ error: `Not a public page: ${blocked}` }, { status: 400 }));
  try {
    const r = await agentStep(owner, body.data, { signal: req.signal });
    if (!r) return withCors(req, Response.json({ error: "Person not found in your StanLead network" }, { status: 404 }));
    return withCors(req, Response.json(r));
  } catch (err) {
    if (req.signal.aborted) return withCors(req, Response.json({ error: "Cancelled" }, { status: 499 }));
    console.error("[crm.agent-step]", (err as Error).message);
    return withCors(req, Response.json({ error: "Smart Scout couldn't take that step right now" }, { status: 502 }));
  }
}

export const OPTIONS = preflight;
