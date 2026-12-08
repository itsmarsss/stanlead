import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// The deck is its own app; `@app` reaches into the Bridge repo for pure code (orbit geometry)
// and the mock-run fixtures, so slides replay the same data the product does.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@app": fileURLToPath(new URL("../", import.meta.url)) } },
  server: { fs: { allow: [".."] } },
});
