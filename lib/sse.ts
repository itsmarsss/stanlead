// Streams a run's events as SSE (dev/docs/04-api-and-events.md § Server: streaming a run).
import type { RunHandle } from "./registry";
import type { RunEvent } from "./events";

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "Connection": "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

export function sseFrom(h: RunHandle, after: number, signal: AbortSignal, endOn: "research.done" | "run.completed") {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      let closed = false;
      let unsub = () => {};
      const ping = setInterval(() => send(`: ping\n\n`), 15_000);   // keeps proxies from cutting the connection
      function close() {
        if (closed) return;
        closed = true;
        clearInterval(ping); unsub();
        try { ctrl.close(); } catch {}
      }
      unsub = h.subscribe(after, ev => {
        if (closed) return;
        send(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
        if (ev.type === endOn || (ev.type === "error" && !ev.recoverable)) close();
      });
      if (closed) unsub();   // the catch-up already ended the stream before unsub was assigned
      signal.addEventListener("abort", close);   // browser left; the run keeps going
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

// A finished run re-attached with GET …/events: the stored events after the cursor, then close.
export function sseList(events: RunEvent[]) {
  const body = events.map(ev => `id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`).join("");
  return new Response(body, { headers: SSE_HEADERS });
}
