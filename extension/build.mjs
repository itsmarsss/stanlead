// Builds the extension into extension/dist and zips it to extension/stanlead-extension.zip.
// Uses the esbuild that already ships with the repo's toolchain (via tsx); no new dependencies.
import { createRequire } from "node:module";
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

// The real-Chrome test build (D59, extension/test/e2e-li-sync.mjs): STANLEAD_TEST_LI_ORIGIN points
// LinkedIn at a local fixture (http://localhost only). It builds into dist-test/ and never touches
// dist/ or the zip, so a shipped build always has __STANLEAD_TEST__ = null.
const testOrigin = process.env.STANLEAD_TEST_LI_ORIGIN;
if (testOrigin && !/^http:\/\/localhost:\d+$/.test(testOrigin)) throw new Error("STANLEAD_TEST_LI_ORIGIN must be http://localhost:<port>");
const test = testOrigin
  ? { liOrigin: testOrigin, ...(process.env.STANLEAD_TEST_STEP_MS ? { stepMs: Number(process.env.STANLEAD_TEST_STEP_MS) } : {}), ...(process.env.STANLEAD_TEST_NO_CDP ? { noCdp: true } : {}) }
  : null;
const dist = path.join(here, test ? (process.env.STANLEAD_TEST_OUT || "dist-test") : "dist");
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
  entryPoints: ["popup", "sidepanel", "options", "theme", "content", "background", "scout-read", "li-button", "li-page", "app-mark", "smart/page"].map(n => path.join(here, "src", `${n}.ts`)),
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome114",
  minify: false,
  legalComments: "none",
  logLevel: "info",
  define: { __STANLEAD_TEST__: JSON.stringify(test) },
});
cpSync(path.join(here, "static"), dist, { recursive: true });

if (test) {
  // The test copy is pre-granted (a permission dialog can't be clicked in a test): tabs, tab
  // groups and the fixture's origin are required there. No zip.
  const file = path.join(dist, "manifest.json");
  const m = JSON.parse(readFileSync(file, "utf8"));
  m.name = "StanLead (fixture test build)";
  m.permissions = [...new Set([...m.permissions, ...(m.optional_permissions ?? [])])];
  m.host_permissions = [...new Set([...m.host_permissions, `${test.liOrigin}/*`])];
  writeFileSync(file, JSON.stringify(m, null, 2));
  console.log(`built ${path.relative(root, dist)} (TEST build: LinkedIn is ${test.liOrigin}${test.noCdp ? ", no debugger" : ""}; never ship it)`);
  process.exit(0);
}

if (existsSync(zip)) rmSync(zip);
execFileSync("zip", ["-qr", zip, "."], { cwd: dist, stdio: "inherit" });
console.log(`built ${path.relative(root, dist)} and ${path.relative(root, zip)}`);
