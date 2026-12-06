export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getEnv } from "@/lib/env";
import { loadPhase } from "@/lib/mock/fixtures";
import { SSE_HEADERS } from "@/lib/sse";

// GET ?phase=1|2[&speed=0.35] streams a recorded fixture, keeping its `t` gaps × speed.
export async function GET(req: Request) {
  if (!getEnv().ALLOW_MOCK) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const phase = q.get("phase") === "2" ? 2 : q.get("phase") === "1" || !q.get("phase") ? 1 : null;
  if (!phase) return Response.json({ error: "phase must be 1 or 2" }, { status: 400 });
  const speed = Number(q.get("speed") ?? "1");
  if (!Number.isFinite(speed) || speed < 0 || speed > 10) return Response.json({ error: "speed must be a number from 0 to 10" }, { status: 400 });

  const events = await loadPhase(phase);
  const signal = req.signal;
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let prevT = events[0]?.t ?? 0;
      for (const ev of events) {
        if (signal.aborted) break;
        await sleep((ev.t - prevT) * speed, signal);
        prevT = ev.t;
        if (signal.aborted) break;
        ctrl.enqueue(enc.encode(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`));
      }
      try { ctrl.close(); } catch {}
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

function sleep(ms: number, signal: AbortSignal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>(resolve => {
    const id = setTimeout(done, ms);
    function done() { clearTimeout(id); signal.removeEventListener("abort", done); resolve(); }
    signal.addEventListener("abort", done);
  });
}
