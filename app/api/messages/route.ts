export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound, parseBody } from "@/lib/apiUtil";
import { saveSnapshot } from "@/lib/db";
import { hooksFor } from "@/lib/hooks";
import { isFatal } from "@/lib/llm";
import { msgKey, writeMessages } from "@/lib/messages";
import { getRun } from "@/lib/registry";
import "@/lib/runner";   // registers the SQLite run loader
import { MessagesBody } from "@/lib/schemas";
import { guard, timeoutSignal, anySignal } from "@/lib/http";

const BUDGET_MS = 25_000;

// POST { runId, pathId, tone?, style? } → Messages (05 § Step 7). Regenerates with a tone, writes
// paths 4–5 on first open, and writes the generic style on demand. The result replaces
// snap.messages[pathId] (or pathId#generic). Words the proper-noun check couldn't place come
// back as `flagged` next to the Messages fields, as in messages.ready, so the panel underlines them.
export async function POST(req: Request) {
  const limited = guard(req, "llm");
  if (limited) return limited;
  const body = await parseBody(req, MessagesBody);
  if ("res" in body) return body.res;
  const { runId, pathId, tone, style = "mine" } = body.data;
  const h = getRun(runId);
  if (!h) return notFound("Run");
  const path = h.snap.paths?.find(p => p.id === pathId);
  if (!path) return notFound("Path");
  const signal = anySignal(req.signal, timeoutSignal(BUDGET_MS));
  try {
    await hooksFor(h, path.nodes.at(-1)!, signal);
    const out = await writeMessages(undefined, h.snap, path, { style, tone, signal });
    if (!out) return Response.json({ error: "Couldn't write the messages. Try again." }, { status: 502 });
    h.snap.messages[msgKey(pathId, style)] = out.messages;
    saveSnapshot(h.snap);
    return Response.json(out.flagged ? { ...out.messages, flagged: out.flagged } : out.messages);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: isFatal(err) ? 503 : 500 });
  }
}
