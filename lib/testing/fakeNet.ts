// A fake network for step tests (vitest only): fakeNet and the world helpers live in fakeFetch.ts,
// which scripts can import too; this file adds the env stubs that need vitest.
import { vi } from "vitest";
import { clearCacheForTests } from "../cache";
import { resetEnvForTests } from "../env";
import { setFetchForTests } from "../http";
import { resetLlmForTests } from "../llm";
import { resetSearchForTests } from "../search";

export * from "./fakeFetch";

export function stubKeys() {
  vi.stubEnv("OPENROUTER_API_KEY", "sk-test");
  vi.stubEnv("MODEL_FAST", "test/fast");
  vi.stubEnv("MODEL_STRONG", "test/strong");
  vi.stubEnv("SEARCH_PROVIDER", "exa");
  vi.stubEnv("SEARCH_API_KEY", "exa-test");
  resetEnvForTests();
}

export function resetNet() {
  setFetchForTests(undefined);
  clearCacheForTests();
  resetLlmForTests();
  resetSearchForTests();
  vi.unstubAllEnvs();
  resetEnvForTests();
}

