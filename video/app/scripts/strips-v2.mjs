#!/usr/bin/env node
// 6 fps filmstrips per beat (incl. 1 s across each transition), cut from a rendered v2 video.
//   node scripts/strips-v2.mjs HeroV2 ../out/hero-v2.mp4   → ../out/filmstrips/v2/HeroV2-B04.png …
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { APP } from "./load-timeline.mjs";

const [cutId = "HeroV2", video] = process.argv.slice(2).filter((a) => a !== "--");
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "v2s-")), "b.mjs");
await build({ entryPoints: [path.join(APP, "src/v2/edit/beats.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const m = await import(pathToFileURL(out).href);
const b = m.buildV2(cutId);
const dir = path.resolve(APP, "..", "out", "filmstrips", "v2");
fs.mkdirSync(dir, { recursive: true });
const v = b.cut.vertical;
for (const s of b.segs) {
  const t0 = Math.max(0, s.from / 30 - 1), t1 = (s.from + s.frames) / 30;
  const n = Math.ceil((t1 - t0) * 6), cols = v ? 16 : 10, rows = Math.ceil(n / cols);
  const file = path.join(dir, `${cutId}-${s.beat.id}.png`);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t0), "-t", String(t1 - t0), "-i", video,
    "-vf", `fps=6,scale=${v ? 120 : 256}:-1,tile=${cols}x${rows}:padding=2:color=white`,
    "-frames:v", "1", file], { stdio: "inherit" });
  console.log(file);
}
