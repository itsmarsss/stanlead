#!/usr/bin/env node
// pnpm still Hero 0:42.5          → ../out/stills/Hero-0m42.50s.png
// pnpm still Hero 42.5 --scale=0.5
// pnpm still BIP60Vertical f=300  (a frame number)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { APP } from "./load-timeline.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--");
const [id = "Hero", when = "0"] = args.filter((a) => !a.startsWith("--"));
const extra = args.filter((a) => a.startsWith("--"));
let frame;
if (/^f=\d+$/.test(when)) frame = Number(when.slice(2));
else {
  const parts = when.split(":").map(Number);
  const s = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0];
  frame = Math.round(s * 30);
}
const OUT = path.resolve(APP, "..", "out", "stills");
fs.mkdirSync(OUT, { recursive: true });
const sec = frame / 30;
const out = path.join(OUT, `${id}-${Math.floor(sec / 60)}m${(sec % 60).toFixed(2).padStart(5, "0")}s.png`);
const r = spawnSync(path.join(APP, "node_modules", ".bin", "remotion"),
  ["still", "src/index.ts", id, out, `--frame=${frame}`, "--image-format=png", ...extra], { cwd: APP, stdio: "inherit" });
if (r.status === 0) console.log(out);
process.exit(r.status ?? 1);
