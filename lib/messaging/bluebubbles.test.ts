// The BlueBubbles transport against a fake fetch: no network, no Mac.
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import { setFetchForTests } from "../http";
import { createBlueBubbles } from "./bluebubbles";
import { getTransport } from "./transport";

type Call = { url: URL; body: Record<string, unknown> };

function fakeFetch(respond: (c: Call, i: number) => Response = () => Response.json({ status: 200 })) {
  const calls: Call[] = [];
  setFetchForTests(async (input, init) => {
    const c = { url: new URL(String(input)), body: JSON.parse(String(init?.body)) as Record<string, unknown> };
    calls.push(c);
    return respond(c, calls.length - 1);
  });
  return calls;
}

afterEach(() => {
  setFetchForTests(undefined);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetEnvForTests();
  delete (globalThis as { __bridgeBlueBubbles?: unknown }).__bridgeBlueBubbles;
});

const bb = (minGapMs = 0) => createBlueBubbles({ url: "https://bb.example/", password: "s3cret pw", minGapMs });

describe("BlueBubbles transport", () => {
  it("posts a text to the one-to-one chat with the password in the query", async () => {
    const calls = fakeFetch();
    await bb().send("+15551234567", "hello");
    expect(calls).toHaveLength(1);
    const { url, body } = calls[0];
    expect(url.origin + url.pathname).toBe("https://bb.example/api/v1/message/text");
    expect(url.searchParams.get("password")).toBe("s3cret pw");
    expect(body).toMatchObject({ chatGuid: "iMessage;-;+15551234567", message: "hello", method: "apple-script" });
    expect(String(body.tempGuid)).toMatch(/^temp-/);
  });

  it("falls back to the new-chat endpoint once when the chat doesn't exist", async () => {
    const calls = fakeFetch((c, i) => i === 0 ? Response.json({ error: { message: "Chat does not exist" } }, { status: 400 }) : Response.json({ status: 200 }));
    await bb().send("kay@example.com", "hi");
    expect(calls.map(c => c.url.pathname)).toEqual(["/api/v1/message/text", "/api/v1/chat/new"]);
    expect(calls[1].body).toMatchObject({ addresses: ["kay@example.com"], message: "hi" });
    expect(calls[1].url.searchParams.get("password")).toBe("s3cret pw");
  });

  it("doesn't retry other errors, and never puts the password in the error", async () => {
    const calls = fakeFetch(() => new Response("Unauthorized", { status: 401 }));
    const err = await bb().send("+1555", "hi").catch((e: unknown) => e as Error);
    expect(calls).toHaveLength(1);
    expect(String(err)).toMatch(/HTTP 401/);
    expect(String(err)).not.toContain("s3cret");
  });

  it("gives up after one new-chat attempt", async () => {
    const calls = fakeFetch(() => new Response("Chat not found", { status: 404 }));
    await expect(bb().send("+1555", "hi")).rejects.toThrow(/new chat failed/);
    expect(calls).toHaveLength(2);
  });

  it("hides network errors that might carry the URL", async () => {
    setFetchForTests(async () => { throw new TypeError("fetch failed https://bb.example/?password=s3cret"); });
    const err = await bb().send("+1555", "hi").catch((e: unknown) => e as Error);
    expect(String(err)).toMatch(/unreachable/);
    expect(String(err)).not.toContain("s3cret");
  });

  it("splits long texts the way the sim does", async () => {
    const calls = fakeFetch();
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here to pad the reply out.`).join(" ");
    await bb().send("+1555", long);
    expect(calls.length).toBeGreaterThan(1);
    for (const c of calls) expect(String(c.body.message).length).toBeLessThanOrEqual(600);
    expect(calls.map(c => c.body.message).join(" ")).toBe(long);
  });

  it("sends about one text per second per chat, other chats unblocked", async () => {
    vi.useFakeTimers();
    const calls = fakeFetch();
    const t = bb(1000);
    const a = t.send("+1", "one");
    const b = t.send("+1", "two");
    const c = t.send("+1", "three");
    const other = t.send("+2", "elsewhere");
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.map(x => x.body.message)).toEqual(["one", "elsewhere"]);
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.map(x => x.body.message)).toEqual(["one", "elsewhere", "two"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls.map(x => x.body.message)).toEqual(["one", "elsewhere", "two", "three"]);
    await Promise.all([a, b, c, other]);
  });

  it("keeps the queue going after a failed send", async () => {
    const calls = fakeFetch((_, i) => i === 0 ? new Response("boom", { status: 500 }) : Response.json({ status: 200 }));
    const t = bb();
    await expect(t.send("+1", "first")).rejects.toThrow(/HTTP 500/);
    await t.send("+1", "second");
    expect(calls.map(c => c.body.message)).toEqual(["first", "second"]);
  });

  it("is what getTransport returns for MESSAGING=bluebubbles, built lazily", () => {
    vi.stubEnv("MESSAGING", "bluebubbles");
    vi.stubEnv("BLUEBUBBLES_URL", "");
    expect(() => getTransport()).toThrow(/BLUEBUBBLES_URL is not set/);
    resetEnvForTests();
    vi.stubEnv("BLUEBUBBLES_URL", "https://bb.example");
    vi.stubEnv("BLUEBUBBLES_PASSWORD", "pw");
    expect(getTransport()).toHaveProperty("receive");
  });

  it("keeps the sim for MESSAGING=sim", () => {
    vi.stubEnv("MESSAGING", "sim");
    expect(getTransport()).toHaveProperty("subscribe");
  });
});
