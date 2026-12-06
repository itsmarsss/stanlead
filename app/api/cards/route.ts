export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { guard } from "@/lib/http";
import { createCard, findCard, isCardError, publicBase } from "@/lib/cards";
import { CardCreateBody } from "@/lib/schemas";

// POST { runId, pathId, edits? } → { id, bridgeUrl, targetUrl }: freezes the path into a card, or
// returns the one that already exists for it on this run or its source run (D25). `edits` are the
// owner's edited messages; an existing card takes them until it is vouched on or accepted.
export async function POST(req: Request) {
  const limited = guard(req, "cards");
  if (limited) return limited;
  const body = await parseBody(req, CardCreateBody);
  if ("res" in body) return body.res;
  const out = createCard(body.data.runId, body.data.pathId, publicBase(req), body.data.edits);
  if (isCardError(out)) return Response.json({ error: out.error }, { status: out.status });
  const { created, ...links } = out;
  return Response.json(links, { status: created ? 201 : 200 });
}

// GET ?runId&pathId → the owner's links for an existing card, or 404.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const v = CardCreateBody.safeParse({ runId: q.get("runId") ?? undefined, pathId: q.get("pathId") ?? undefined });
  if (!v.success) return Response.json({ error: "runId and pathId are required" }, { status: 400 });
  const out = findCard(v.data.runId, v.data.pathId, publicBase(req));
  if (isCardError(out)) return Response.json({ error: out.error }, { status: out.status });
  return Response.json(out);
}
