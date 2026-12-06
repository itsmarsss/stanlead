#!/usr/bin/env node
// Prints the v2 cuts' beat tables (start, length, VO, scene source). `node scripts/timeline-v2.mjs`
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { APP } from "./load-timeline.mjs";

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "v2tl-")), "b.mjs");
await build({ entryPoints: [path.join(APP, "src/v2/edit/beats.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const m = await import(pathToFileURL(out).href);
const dir = path.join(APP, "src/v2/graph/scenes");
const scenes = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n") : "";
const fmt = (f) => { const s = f / 30; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`; };
for (const id of Object.keys(m.V2CUTS)) {
  let b;
  try { b = m.buildV2(id); } catch (e) { console.log(`\n${id}: ERROR ${e.message}`); continue; }
  console.log(`\n${id}  ${b.cut.width}x${b.cut.height}  ${fmt(b.frames)}`);
  for (const s of b.segs) {
    const has = new RegExp(`export const Beat${s.beat.id.slice(1)}\\b`).test(scenes);
    const src = s.beat.id === "B07" ? "edit card" : has ? "graph scene" : "placeholder";
    console.log(`  ${fmt(s.from)}  ${(s.frames / 30).toFixed(2).padStart(5)}s  ${s.beat.id} ${s.beat.name.padEnd(20)} ${s.vo ? "vo " + (s.vo.frames / 30).toFixed(1) + "s" : "      "}  ${src}`);
  }
}
