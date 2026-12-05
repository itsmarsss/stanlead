export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound } from "@/lib/apiUtil";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader

// GET the run snapshot (reload, debugging). Works after a restart: rebuilt from SQLite.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = getRun((await params).id);
  return h ? Response.json(h.snap) : notFound("Run");
}
