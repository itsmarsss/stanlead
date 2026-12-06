import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { clearCacheForTests, countCached } from "./cache";
import { resetEnvForTests } from "./env";
import { setFetchForTests } from "./http";
import { isFatal, llm, resetLlmForTests, stripFences } from "./llm";
import { RunHandle } from "./registry";
import { emptySnapshot } from "./testing/ctx";

type Call = { url: string; body: Record<string, unknown>; headers: Headers };

// A recorded-shape OpenRouter chat completion.
function completion(content: string) {
  return { id: "gen-1", object: "chat.completion", created: 1, model: "test/fast",
    choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
    usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } };
}

function fakeOpenRouter(replies: (() => Response)[]) {
  const calls: Call[] = [];
  setFetchForTests(async (input, init) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
    const next = replies.shift();
    if (!next) throw new Error("unexpected extra call");
    return next();
  });
  return calls;
}

const ok = (content: string) => () => Response.json(completion(content));
const status = (code: number, message: string) => () => Response.json({ error: { message, code } }, { status: code });

const Schema = z.object({ answer: z.string() });

beforeEach(() => {
  vi.stubEnv("OPENROUTER_API_KEY", "sk-test");
  vi.stubEnv("MODEL_FAST", "test/fast");
  vi.stubEnv("MODEL_STRONG", "test/strong");
  resetEnvForTests();
});
afterEach(() => { setFetchForTests(undefined); clearCacheForTests(); resetLlmForTests(); vi.unstubAllEnvs(); resetEnvForTests(); vi.useRealTimers(); });

describe("llm", () => {
  it("calls OpenRouter in JSON mode, validates, caches, and logs debug events", async () => {
    const calls = fakeOpenRouter([ok('```json\n{"answer":"yes"}\n```')]);
    const h = new RunHandle(emptySnapshot({ name: "T", links: [] }, "goal goal"));
    expect(await llm({ tier: "fast", prompt: "Q?", schema: Schema, tag: "t" }, h)).toEqual({ answer: "yes" });
    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[0].body).toMatchObject({ model: "test/fast", temperature: 0, max_tokens: 1500, response_format: { type: "json_object" }, reasoning: { effort: "low" } });
    expect(calls[0].headers.get("x-title")).toBe("StanLead");
    expect(calls[0].headers.get("http-referer")).toBe("http://localhost:3000");
    expect(JSON.stringify(calls[0].body)).toContain("Return only JSON.");

    expect(await llm({ tier: "fast", prompt: "Q?", schema: Schema, tag: "t" }, h)).toEqual({ answer: "yes" });
    expect(calls).toHaveLength(1);   // second call: cache hit, no network
    const dbg = h.events.filter(e => e.type === "debug").map(e => e.type === "debug" && e.detail);
    expect(dbg).toEqual([
      expect.objectContaining({ tag: "t", cache: false, model: "test/fast", inTok: 120, outTok: 30 }),
      expect.objectContaining({ tag: "t", cache: true }),
    ]);
  });

  it("uses the strong model and its defaults", async () => {
    const calls = fakeOpenRouter([ok('{"answer":"s"}')]);
    await llm({ tier: "strong", prompt: "Q2", schema: Schema, tag: "t", temperature: 0.4 });
    expect(calls[0].body).toMatchObject({ model: "test/strong", max_tokens: 2500, temperature: 0.4 });
  });

  it("returns null after exactly one corrective retry and caches nothing", async () => {
    const calls = fakeOpenRouter([ok('{"answer":1}'), ok('{"nope":true}')]);
    expect(await llm({ tier: "fast", prompt: "Q3", schema: Schema, tag: "t" })).toBeNull();
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].body)).toContain("Your previous reply was invalid: answer:");
    expect(countCached("llm")).toBe(0);
  });

  it("retries once after invalid JSON and succeeds", async () => {
    const calls = fakeOpenRouter([ok("not json"), ok('{"answer":"fixed"}')]);
    expect(await llm({ tier: "fast", prompt: "Q4", schema: Schema, tag: "t" })).toEqual({ answer: "fixed" });
    expect(JSON.stringify(calls[1].body)).toContain("not valid JSON");
  });

  it("throws a fatal error on a bad key (401) and on exhausted credits (402)", async () => {
    fakeOpenRouter([status(401, "No auth credentials found")]);
    const err = await llm({ tier: "fast", prompt: "Q5", schema: Schema, tag: "t" }).catch(e => e);
    expect(isFatal(err)).toBe(true);
    fakeOpenRouter([status(402, "Insufficient credits")]);
    const err2 = await llm({ tier: "fast", prompt: "Q6", schema: Schema, tag: "t" }).catch(e => e);
    expect(isFatal(err2)).toBe(true);
    expect(countCached("llm")).toBe(0);
  });

  it("treats a missing key as fatal", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    resetEnvForTests();
    const err = await llm({ tier: "fast", prompt: "Q7", schema: Schema, tag: "t" }).catch(e => e);
    expect(isFatal(err)).toBe(true);
    expect(String(err)).toContain("OPENROUTER_API_KEY");
  });

  it("retries 429 and 5xx with backoff", async () => {
    const calls = fakeOpenRouter([status(429, "rate limited"), status(503, "busy"), ok('{"answer":"third"}')]);
    expect(await llm({ tier: "fast", prompt: "Q8", schema: Schema, tag: "t" })).toEqual({ answer: "third" });
    expect(calls).toHaveLength(3);
  });

  it("drops response_format for a model that rejects it, and remembers", async () => {
    const calls = fakeOpenRouter([status(400, "response_format is not supported by this model"), ok('{"answer":"a"}'), ok('{"answer":"b"}')]);
    expect(await llm({ tier: "fast", prompt: "Q9", schema: Schema, tag: "t" })).toEqual({ answer: "a" });
    expect(calls[1].body.response_format).toBeUndefined();
    await llm({ tier: "fast", prompt: "Q10", schema: Schema, tag: "t" });
    expect(calls[2].body.response_format).toBeUndefined();
  });

  it("returns null on other 4xx without retrying", async () => {
    const calls = fakeOpenRouter([status(400, "bad request")]);
    expect(await llm({ tier: "fast", prompt: "Q11", schema: Schema, tag: "t" })).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("returns null quickly when the caller aborts", async () => {
    const ac = new AbortController();
    setFetchForTests((_i, init) => new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))));
    const p = llm({ tier: "fast", prompt: "Q12", schema: Schema, tag: "t", signal: ac.signal });
    setTimeout(() => ac.abort(), 10);
    expect(await p).toBeNull();
  });

  it("stripFences handles fenced and bare JSON", () => {
    expect(stripFences('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripFences(' {"a":1} ')).toBe('{"a":1}');
  });
});
