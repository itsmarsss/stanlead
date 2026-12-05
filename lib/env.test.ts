import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnv, requireEnv, resetEnvForTests } from "./env";

afterEach(() => { vi.unstubAllEnvs(); resetEnvForTests(); });

describe("env", () => {
  it("parses an empty environment with the documented defaults", () => {
    for (const k of ["OPENROUTER_API_KEY", "SEARCH_PROVIDER", "ALLOW_MOCK", "TARGETS", "BLOCK_DOMAINS"]) vi.stubEnv(k, "");
    const env = getEnv();
    expect(env.SEARCH_PROVIDER).toBe("exa");
    expect(env.ALLOW_MOCK).toBe(false);
    expect(env.TARGETS).toBe(3);
    expect(env.BLOCK_DOMAINS).toEqual(["pinterest.com", "quora.com"]);
    expect(env.OPENROUTER_API_KEY).toBeUndefined();
  });

  it("only throws for a missing key when a live feature asks for it", () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect(() => requireEnv("OPENROUTER_API_KEY")).toThrow(/OPENROUTER_API_KEY is not set/);
  });

  it("names bad variables without echoing their values", () => {
    vi.stubEnv("SEARCH_PROVIDER", "bing-secret-value");
    expect(() => getEnv()).toThrow(/SEARCH_PROVIDER/);
    try { getEnv(); } catch (e) { expect(String(e)).not.toContain("bing-secret-value"); }
  });

  it("reads ALLOW_MOCK=1", () => {
    vi.stubEnv("ALLOW_MOCK", "1");
    expect(getEnv().ALLOW_MOCK).toBe(true);
  });
});
