export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { hello } from "@/lib/chat-tools";
import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerFrom, signIn } from "@/lib/auth/session";

// GET ?owner=…&hour=0-23&name=… → { text, cards, suggestions } (D55): the greeting the side panel
// shows when it opens, from this week's nudges. No model call.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const q = new URL(req.url).searchParams;
  const ownerKey = ownerFrom(req);
  if (!ownerKey) return withCors(req, signIn());
  const hour = Number(q.get("hour"));
  return withCors(req, Response.json(hello(ownerKey, Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : new Date().getHours(), q.get("name")?.slice(0, 100) ?? undefined)));
}

export const OPTIONS = preflight;
