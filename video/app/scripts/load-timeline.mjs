// Bundles src/timeline.ts with esbuild so Node scripts can read the same timeline Remotion uses.
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function loadTimeline() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bridge-tl-")), "timeline.mjs");
  await build({
    entryPoints: [path.join(APP, "src", "timeline.ts")],
    bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error",
  });
  return import(pathToFileURL(out).href);
}
