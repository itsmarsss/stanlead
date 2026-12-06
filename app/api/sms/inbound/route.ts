export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { markInbound } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { blueBubblesTransport } from "@/lib/messaging/bluebubbles";
import { startBridge } from "@/lib/messaging/conversation";
import { handleWebhook } from "@/lib/messaging/inbound";

// POST ?secret=: the BlueBubbles "new message" webhook (#59). Answers at once; the conversation
// engine replies over the BlueBubbles API afterwards (rate-limited sends take seconds).
// Only with MESSAGING=bluebubbles.
export async function POST(req: Request) {
  const env = getEnv();
  if (env.MESSAGING !== "bluebubbles") return new Response("Not found", { status: 404 });
  return handleWebhook(req, {
    secret: env.SMS_WEBHOOK_SECRET,
    seen: markInbound,
    deliver: (from, text) => {
      const t = blueBubblesTransport();
      startBridge(t);
      void t.receive(from, text).catch((err: unknown) => {
        console.error(`sms inbound: ${err instanceof Error ? err.message : String(err)}`);
      });
    },
    debug: msg => { if (env.LOG_LEVEL === "debug") console.debug(msg); },
  });
}
