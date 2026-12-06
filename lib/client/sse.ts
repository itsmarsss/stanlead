// Reads SSE from a fetch (POST or GET) with a stream reader; EventSource only supports GET.
import type { RunEvent } from "../events";

// The server writes a comment every 10 s (lib/sse.ts PING_MS). Nothing at all for 35 s means
// the connection died without closing (a proxy or Wi-Fi drop), so the read gives up and the
// caller re-attaches from the last seq instead of waiting forever.
export const IDLE_MS = 35_000;

export class StreamIdleError extends Error {
  constructor() { super("The connection went quiet"); this.name = "StreamIdleError"; }
}

export async function streamEvents(
  url: string, body: unknown | null,
  onEvent: (e: RunEvent) => void, signal: AbortSignal,
  opts: { idleMs?: number } = {},
) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const idleMs = opts.idleMs ?? IDLE_MS;
  let buf = "";
  for (;;) {
    const { value, done } = await readOrIdle(reader, idleMs);
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = frame.split("\n").filter(l => l.startsWith("data: ")).map(l => l.slice(6)).join("\n");
      if (data) onEvent(JSON.parse(data));
    }
  }
}

async function readOrIdle(reader: ReadableStreamDefaultReader<string>, idleMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const idle = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new StreamIdleError()), idleMs); });
  try {
    return await Promise.race([reader.read(), idle]);
  } catch (err) {
    if (err instanceof StreamIdleError) reader.cancel().catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
