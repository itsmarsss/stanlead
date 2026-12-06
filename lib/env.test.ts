import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnv, isLocalUrl, requireEnv, resetEnvForTests } from "./env";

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

  it("defaults PUBLIC_BASE_URL to localhost:3000, or to localhost on PORT when PORT is set", () => {
    vi.stubEnv("PUBLIC_BASE_URL", "");
    vi.stubEnv("PORT", "");
    expect(getEnv().PUBLIC_BASE_URL).toBe("http://localhost:3000");
    resetEnvForTests();
    vi.stubEnv("PORT", "3001");
    expect(getEnv().PUBLIC_BASE_URL).toBe("http://localhost:3001");
    resetEnvForTests();
    vi.stubEnv("PUBLIC_BASE_URL", "https://bridge.example.app");
    expect(getEnv().PUBLIC_BASE_URL).toBe("https://bridge.example.app");
  });

  it("tells a localhost URL from a public one", () => {
    expect(isLocalUrl("http://localhost:3001")).toBe(true);
    expect(isLocalUrl("http://127.0.0.1/x")).toBe(true);
    expect(isLocalUrl("https://bridge.up.railway.app")).toBe(false);
    expect(isLocalUrl("https://localhost.example.com")).toBe(false);
  });
});
