export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { settleClient, ToolResultBody } from "@/lib/chat";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// POST { owner, callId, ok, result?, error? }: what the extension's client tool returned (D55).
// 404 when no chat turn of this owner is waiting for that callId.
export async function POST(req: Request) {
  const limited = guard(req, "crm", 256 * 1024);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, ToolResultBody);
  if ("res" in body) return withCors(req, body.res);
  const ownerKey = ownerKeyForClaim(body.data.owner);
  if (!ownerKey) return withCors(req, badOwner());
  const { callId, ok, result, error } = body.data;
  const settled = settleClient(ownerKey, callId, ok ? { ok: true, result: result ?? {} } : { ok: false, error: error || "The browser couldn't do that" });
  return withCors(req, settled ? Response.json({ ok: true }) : Response.json({ error: "No chat is waiting for that call" }, { status: 404 }));
}

export const OPTIONS = preflight;
