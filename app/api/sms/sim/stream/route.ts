export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getEnv } from "@/lib/env";
import { limitStream } from "@/lib/http";
import { simTransport } from "@/lib/messaging/sim";
import { SSE_HEADERS } from "@/lib/sse";

// GET ?from=<handle>: the fake phone's thread as SSE, `data: { dir, text, at }` per text (the
// thread so far, then live). Only with ALLOW_MOCK=1 and MESSAGING=sim.
export async function GET(req: Request) {
  const env = getEnv();
  if (!env.ALLOW_MOCK || env.MESSAGING !== "sim") return new Response("Not found", { status: 404 });
  const from = new URL(req.url).searchParams.get("from")?.trim();
  if (!from || from.length > 64) return Response.json({ error: "from must be 1-64 characters" }, { status: 400 });
  return limitStream(req, () => sseThread(req, from));
}

function sseThread(req: Request, from: string) {
  const sim = simTransport();
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      for (const m of sim.history(from)) send(`data: ${JSON.stringify(m)}\n\n`);
      const unsub = sim.subscribe(from, m => send(`data: ${JSON.stringify(m)}\n\n`));
      const ping = setInterval(() => send(`: ping\n\n`), 15_000);
      req.signal.addEventListener("abort", () => {
        clearInterval(ping); unsub();
        try { ctrl.close(); } catch {}
      });
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}
