export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { connectionsRoute } from "@/lib/boosters";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { ConnectionsBody } from "@/lib/schemas";

// POST { connections: { name, company?, position?, connectedOn?, url? }[] } (#31): A's LinkedIn
// connections, parsed in the browser. The schema is strict, so a row with an email is a 400.
// 404 for an unknown run, 409 while ranking.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = getRun((await params).id);
  if (!h) return notFound("Run");
  const body = await parseBody(req, ConnectionsBody);
  if ("res" in body) return body.res;
  const r = connectionsRoute(h, body.data);
  return Response.json(r.body, { status: r.status });
}
