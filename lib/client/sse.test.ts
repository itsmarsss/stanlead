import { afterEach, describe, expect, it, vi } from "vitest";
import { IDLE_MS, StreamIdleError, streamEvents } from "./sse";
import { PING_MS } from "../sse";
import type { RunEvent } from "../events";

const frame = (ev: object) => `id: ${(ev as RunEvent).seq}\ndata: ${JSON.stringify(ev)}\n\n`;
const e0 = { seq: 0, t: 0, type: "run.started", runId: "r1", replay: false, phase: 1 };
const e1 = { seq: 1, t: 5, type: "step.started", step: "profile", label: "Reading about you" };
const e2 = { seq: 2, t: 9, type: "research.done", stats: { pagesRead: 0, edgesVerified: 0, edgesRejected: 0, people: 0, ms: 9 } };

function mockFetch(chunks: string[]) {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close(); },
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
}

async function collect(chunks: string[], body: unknown = null) {
  mockFetch(chunks);
  const got: RunEvent[] = [];
  await streamEvents("/x", body, e => got.push(e), new AbortController().signal);
  return got;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("streamEvents", () => {
  it("reassembles a frame split across chunks", async () => {
    const f = frame(e0);
    const got = await collect([f.slice(0, 7), f.slice(7, 30), f.slice(30, -1), f.slice(-1)]);
    expect(got).toEqual([e0]);
  });

  it("reads several frames from one chunk", async () => {
    expect(await collect([frame(e0) + frame(e1) + frame(e2)])).toEqual([e0, e1, e2]);
  });

  it("splits on the blank line even when it straddles chunks, and skips pings", async () => {
    const all = frame(e0) + ": ping\n\n" + frame(e1);
    const cut = frame(e0).length - 1;
    expect(await collect([all.slice(0, cut), all.slice(cut)])).toEqual([e0, e1]);
  });

  it("handles multi-byte characters split between chunks", async () => {
    const ev = { ...e1, label: "Mapping who’s around them" };
    const bytes = new TextEncoder().encode(frame(ev));
    const i = bytes.indexOf(0xe2) + 1;   // cut inside the curly apostrophe
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, i)); c.enqueue(bytes.slice(i)); c.close(); } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
    const got: RunEvent[] = [];
    await streamEvents("/x", null, e => got.push(e), new AbortController().signal);
    expect(got).toEqual([ev]);
  });

  it("POSTs JSON when given a body and throws on HTTP errors", async () => {
    mockFetch([frame(e0)]);
    await streamEvents("/api/run", { goal: "g" }, () => {}, new AbortController().signal);
    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ goal: "g" }));

    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 404 })));
    await expect(streamEvents("/x", null, () => {}, new AbortController().signal)).rejects.toThrow("HTTP 404");
  });

  it("gives up on a connection that goes silent (no events, no pings), so the caller re-attaches", async () => {
    const enc = new TextEncoder();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(enc.encode(frame(e0))); },   // then nothing, and never closes
      cancel() { cancelled = true; },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
    const got: RunEvent[] = [];
    await expect(streamEvents("/x", null, e => got.push(e), new AbortController().signal, { idleMs: 30 })).rejects.toBeInstanceOf(StreamIdleError);
    expect(got).toEqual([e0]);
    expect(cancelled).toBe(true);
  });

  it("keeps a quiet stream alive as long as pings arrive", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        for (let i = 0; i < 4; i++) { c.enqueue(enc.encode(": ping\n\n")); await new Promise(r => setTimeout(r, 15)); }
        c.enqueue(enc.encode(frame(e2))); c.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
    const got: RunEvent[] = [];
    await streamEvents("/x", null, e => got.push(e), new AbortController().signal, { idleMs: 40 });
    expect(got).toEqual([e2]);
    expect(IDLE_MS).toBeGreaterThanOrEqual(3 * PING_MS);   // three missed pings, not one late one
  });
});
