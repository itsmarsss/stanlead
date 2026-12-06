import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // tsconfig keeps JSX for Next ("preserve"); component tests need it compiled.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "spike/**", ".claude/**", "extension/dist/**", "deck/**"],
    // Each test file gets its own in-memory SQLite database; tests never touch ./data.
    env: { CACHE_PATH: ":memory:" },
    // The pipeline tests run whole fake runs, and llm()'s real 0.5 s + 1.5 s backoff makes them
    // take 2-3 s; under load (flake sweep, Dec 6) one crossed vitest's 5 s default. The timeout
    // is a hang guard, not an assertion: timing properties live in the tests' own bounds.
    testTimeout: 20_000,
  },
});
