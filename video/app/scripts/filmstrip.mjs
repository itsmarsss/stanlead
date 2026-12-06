#!/usr/bin/env node
// 6 fps contact sheet of a time range, for checking fast sections and transitions.
//   node scripts/filmstrip.mjs Hero 0:27 0:31 [--scale=0.3] [--cols=8] [--no-bundle]
// → ../out/filmstrips/<Cut>-<start>-<end>.png  (frames every 5th, i.e. 6 fps)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP } from "./load-timeline.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--");
const pos = args.filter((a) => !a.startsWith("--"));
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d);
const [id, a, b] = pos;
const toF = (s) => { const p = s.split(":").map(Number); return Math.round((p.length === 2 ? p[0] * 60 + p[1] : p[0]) * 30); };
const f0 = toF(a), f1 = toF(b);
const bin = path.join(APP, "node_modules", ".bin", "remotion");
const bundleDir = path.join(APP, "build");
if (!args.includes("--no-bundle") || !fs.existsSync(bundleDir)) {
  const r = spawnSync(bin, ["bundle", "src/index.ts", `--out-dir=${bundleDir}`, "--log=error"], { cwd: APP, stdio: "inherit" });
  if (r.status !== 0) process.exit(1);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "strip-"));
const r = spawnSync(bin, ["render", bundleDir, id, tmp, "--sequence", "--image-format=jpeg", `--frames=${f0}-${f1}`, `--scale=${opt("scale", "0.3")}`, "--log=error"], { cwd: APP, stdio: "inherit" });
if (r.status !== 0) process.exit(1);
const files = fs.readdirSync(tmp).filter((f) => /\.jpe?g$/.test(f)).sort();
const picked = files.filter((_, i) => i % 5 === 0);
const list = path.join(tmp, "list.txt");
fs.writeFileSync(list, picked.map((f) => `file '${path.join(tmp, f)}'\nduration 1\n`).join(""));
const cols = Number(opt("cols", "8"));
const rows = Math.ceil(picked.length / cols);
const outDir = path.resolve(APP, "..", "out", "filmstrips");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${id}-${a.replace(":", "m")}-${b.replace(":", "m")}.png`);
spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-vf", `tile=${cols}x${rows}:padding=3:color=white`, "-frames:v", "1", out], { stdio: "inherit" });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(out);
