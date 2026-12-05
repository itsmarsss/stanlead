import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheKey, canonicalJson, clearCacheForTests, get, put } from "./cache";

afterEach(() => { clearCacheForTests(); vi.useRealTimers(); });

describe("cache", () => {
  it("canonicalJson sorts keys at every depth", () => {
    expect(canonicalJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: 3 } })).toBe('{"a":{"c":3,"d":[{"y":2,"z":1}]},"b":1}');
  });

  it("cacheKey ignores key order but not kind or values", () => {
    expect(cacheKey("llm", { a: 1, b: 2 })).toBe(cacheKey("llm", { b: 2, a: 1 }));
    expect(cacheKey("llm", { a: 1 })).not.toBe(cacheKey("search", { a: 1 }));
    expect(cacheKey("llm", { a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });

  it("put/get round-trips and honours the ttl", () => {
    vi.useFakeTimers();
    put("k1", "search", { hits: [1] });
    put("k2", "page", { failed: true }, 60 * 60 * 1000);
    expect(get("k1")).toEqual({ hits: [1] });
    expect(get("missing")).toBeUndefined();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(get("k2")).toBeUndefined();
    expect(get("k1")).toEqual({ hits: [1] });
  });
});
