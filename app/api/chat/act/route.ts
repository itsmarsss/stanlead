export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { act, ActBody } from "@/lib/chat-tools";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";
import "@/lib/runner";   // registers the SQLite run loader

// POST one card button (D55), no model: { act: "tap" | "dismiss" | "save" | "messages", … } →
// { ok, text? , card? }. Run actions only on the owner's own runs (403 otherwise).
export async function POST(req: Request) {
  const limited = guard(req, "know");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, ActBody);
  if ("res" in body) return withCors(req, body.res);
  const ownerKey = ownerKeyForClaim(body.data.owner);
  if (!ownerKey) return withCors(req, badOwner());
  try {
    const r = await act(ownerKey, body.data, req.signal);
    return withCors(req, Response.json(r.body, { status: r.status }));
  } catch (err) {
    console.error("[chat.act]", (err as Error).message);
    return withCors(req, Response.json({ error: "StanLead couldn't do that right now" }, { status: 502 }));
  }
}

export const OPTIONS = preflight;
