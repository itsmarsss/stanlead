import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "spike/**"],
    // Each test file gets its own in-memory SQLite database; tests never touch ./data.
    env: { CACHE_PATH: ":memory:" },
  },
});
