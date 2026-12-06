// Builds the extension into extension/dist and zips it to extension/stanlead-extension.zip.
// Uses the esbuild that already ships with the repo's toolchain (via tsx); no new dependencies.
import { createRequire } from "node:module";
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const dist = path.join(here, "dist");
const zip = path.join(here, "stanlead-extension.zip");

const require = createRequire(import.meta.url);
let esbuild;
try { esbuild = require("esbuild"); }
catch { esbuild = createRequire(require.resolve("tsx/package.json"))("esbuild"); }

// Type-check the extension first (the app's tsconfig excludes extension/).
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(here, "tsconfig.json")], { stdio: "inherit" });

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
await esbuild.build({
  entryPoints: ["popup", "sidepanel", "options", "content", "background", "scout-read", "li-button", "li-page", "app-mark", "smart/page"].map(n => path.join(here, "src", `${n}.ts`)),
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome114",
  minify: false,
  legalComments: "none",
  logLevel: "info",
});
cpSync(path.join(here, "static"), dist, { recursive: true });

if (existsSync(zip)) rmSync(zip);
execFileSync("zip", ["-qr", zip, "."], { cwd: dist, stdio: "inherit" });
console.log(`built ${path.relative(root, dist)} and ${path.relative(root, zip)}`);
