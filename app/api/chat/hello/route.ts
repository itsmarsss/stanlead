export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { hello } from "@/lib/chat-tools";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// GET ?owner=…&hour=0-23&name=… → { text, cards, suggestions } (D55): the greeting the side panel
// shows when it opens, from this week's nudges. No model call.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const q = new URL(req.url).searchParams;
  const ownerKey = ownerKeyForClaim(q.get("owner") ?? "");
  if (!ownerKey) return withCors(req, badOwner());
  const hour = Number(q.get("hour"));
  return withCors(req, Response.json(hello(ownerKey, Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : new Date().getHours(), q.get("name")?.slice(0, 100) ?? undefined)));
}

export const OPTIONS = preflight;
