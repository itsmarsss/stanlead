export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { guard } from "@/lib/http";
import { getRun } from "@/lib/registry";
import { applyKnow } from "@/lib/runner";
import { KnowBody } from "@/lib/schemas";

// POST a tap ({ personId, closeness, voiceNote? }), an untap ({ remove: true }) or a dismiss
// ({ dismiss: true }). 404 for an unknown run or person, 409 while ranking.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = guard(req, "know");
  if (limited) return limited;
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, KnowBody);
  if ("res" in body) return body.res;
  const r = applyKnow(h, body.data);
  return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status });
}
