#!/usr/bin/env node
// Renders review stills for every segment of every cut (or the cuts named): one at 60 % through
// each segment, plus the last frame of cards. Output: ../out/review/<Cut>/<nn>-<shot>-<frame>.png
//   pnpm stills:review            all cuts
//   pnpm stills:review Hero       one cut
//   --at=0.6,0.95                 fractions through each segment
//   --scale=0.5                   smaller
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { APP, loadTimeline } from "./load-timeline.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--");
const cuts = args.filter((a) => !a.startsWith("--"));
const atArg = args.find((a) => a.startsWith("--at="));
const fracs = atArg ? atArg.slice(5).split(",").map(Number) : [0.6];
const pass = args.filter((a) => a.startsWith("--scale"));
const tl = await loadTimeline();
const bin = path.join(APP, "node_modules", ".bin", "remotion");
// Bundle once, then every still reuses it (much faster than re-bundling per frame).
const bundleDir = path.join(APP, "build");
const rb = spawnSync(bin, ["bundle", "src/index.ts", `--out-dir=${bundleDir}`, "--log=error"], { cwd: APP, stdio: "inherit" });
if (rb.status !== 0) process.exit(rb.status ?? 1);

for (const id of cuts.length ? cuts : Object.keys(tl.CUTS)) {
  const b = tl.buildCut(id);
  const dir = path.resolve(APP, "..", "out", "review", id);
  fs.mkdirSync(dir, { recursive: true });
  const frames = [];
  b.segments.forEach((s, i) => {
    for (const fr of fracs) frames.push({ f: s.from + Math.min(s.frames - 1, Math.round(s.frames * fr)), name: `${String(i).padStart(2, "0")}-${s.shot.id}` });
  });
  for (const { f, name } of frames) {
    const out = path.join(dir, `${name}-${f}.png`);
    const r = spawnSync(bin, ["still", bundleDir, id, out, `--frame=${f}`, "--image-format=png", "--log=error", ...pass], { cwd: APP, stdio: "inherit" });
    if (r.status !== 0) process.exit(r.status ?? 1);
    console.log(out);
  }
}
