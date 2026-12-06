export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { isSmsOptedOut, markInbound, setSmsOptOut } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { startBridge } from "@/lib/messaging/conversation";
import { handlePingramWebhook, pingramTransport } from "@/lib/messaging/pingram";

const logErr = (err: unknown) => console.error(`sms pingram: ${err instanceof Error ? err.message : String(err)}`);

// POST: Pingram's signed event webhook (D64): SMS_INBOUND, SMS_UNSUBSCRIBE, SMS_SUBSCRIBE.
// Answers at once (Pingram times out at 6 s); the conversation engine replies over Pingram
// afterwards. The sender's number is their identity. Only with MESSAGING=pingram.
export async function POST(req: Request) {
  const env = getEnv();
  if (env.MESSAGING !== "pingram") return new Response("Not found", { status: 404 });
  return handlePingramWebhook(req, {
    secret: env.PINGRAM_WEBHOOK_SECRET,
    seen: markInbound,
    deliver: (from, text) => {
      const t = pingramTransport();
      startBridge(t);
      void t.receive(from, text).catch(logErr);
    },
    reply: (to, text) => { void pingramTransport().sendRaw(to, text).catch(logErr); },
    optOut: (handle, out) => setSmsOptOut(handle, out),
    isOptedOut: isSmsOptedOut,
    debug: msg => { if (env.LOG_LEVEL === "debug") console.debug(msg); },
  });
}
