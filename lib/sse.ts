// Streams a run's events as SSE (dev/docs/04-api-and-events.md § Server: streaming a run).
import type { RunHandle } from "./registry";
import type { RunEvent } from "./events";

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "Connection": "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

// Railway's proxy (and most others) closes a connection that's idle for a while, and the
// orbit's quiet tail can go 10+ s without an event. A comment line every 10 s keeps it open;
// the client's watchdog (lib/client/sse.ts) treats 3 missed pings as a dead connection.
export const PING_MS = 10_000;

export function sseFrom(h: RunHandle, after: number, signal: AbortSignal, endOn: "research.done" | "run.completed" | "deeper.done") {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      let closed = false;
      let unsub = () => {};
      send(`: open\n\n`);                                     // flushes the headers through buffering proxies at once
      const ping = setInterval(() => send(`: ping\n\n`), PING_MS);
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

/**
 * Streams the events `work` emits as SSE (no ids: nothing to resume), with the same pings, and
 * closes when it settles. A client that leaves (or a cancelled body) aborts `work`'s signal.
 */
export function sseWork<E>(signal: AbortSignal, work: (emit: (e: E) => void, signal: AbortSignal) => Promise<unknown>) {
  const enc = new TextEncoder();
  const stop = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      let closed = false;
      const send = (s: string) => { if (!closed) try { ctrl.enqueue(enc.encode(s)); } catch {} };
      send(`: open\n\n`);
      const ping = setInterval(() => send(`: ping\n\n`), PING_MS);
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        try { ctrl.close(); } catch {}
      };
      signal.addEventListener("abort", () => { stop.abort(); close(); }, { once: true });
      work(e => send(`data: ${JSON.stringify(e)}\n\n`), stop.signal).catch(() => {}).finally(close);
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}
