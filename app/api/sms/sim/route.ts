export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { getEnv } from "@/lib/env";
import { guard } from "@/lib/http";
import { startBridge } from "@/lib/messaging/conversation";
import { simTransport } from "@/lib/messaging/sim";

const SimInbound = z.object({ from: z.string().trim().min(1).max(64), text: z.string().trim().min(1).max(1000) }).strict();

// POST { from, text }: a text to StanLead from the /dev/phone fake phone (#58). Replies arrive on
// GET /api/sms/sim/stream?from=. Only with ALLOW_MOCK=1 and MESSAGING=sim.
export async function POST(req: Request) {
  const env = getEnv();
  if (!env.ALLOW_MOCK || env.MESSAGING !== "sim") return new Response("Not found", { status: 404 });
  const limited = guard(req, "sms");
  if (limited) return limited;
  const body = await parseBody(req, SimInbound);
  if ("res" in body) return body.res;
  const sim = simTransport();
  startBridge(sim);
  await sim.receive(body.data.from, body.data.text);
  return Response.json({ ok: true });
}
