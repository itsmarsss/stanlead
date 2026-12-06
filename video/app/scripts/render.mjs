#!/usr/bin/env node
// pnpm render:all                → ../out/hero.mp4, bip60.mp4, bip60-vertical.mp4, teaser15.mp4, thumbnail.png
// pnpm render Hero Teaser15      → just those
// pnpm render:proxy  (--proxy)   → ../out/proxy/hero.mp4 at half size, fast
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { APP } from "./load-timeline.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--");
const proxy = args.includes("--proxy");
const ids = args.filter((a) => !a.startsWith("--"));
const NAMES = { Hero: "hero.mp4", BIP60: "bip60.mp4", BIP60Vertical: "bip60-vertical.mp4", Teaser15: "teaser15.mp4", Thumbnail: "thumbnail.png", HeroV2: "hero-v2.mp4", BIP60V2: "bip60-v2.mp4", Teaser15V2: "teaser15-v2.mp4", DeckFilm: "StanLead-deck-walkthrough.mp4" };
const OUT = path.resolve(APP, "..", "out", proxy ? "proxy" : "");
fs.mkdirSync(OUT, { recursive: true });
const bin = path.join(APP, "node_modules", ".bin", "remotion");

for (const id of ids.length ? ids : ["Hero"]) {
  const name = NAMES[id];
  if (!name) { console.error(`unknown composition ${id}`); process.exit(1); }
  const out = path.join(OUT, name);
  const cmd = id === "Thumbnail"
    ? ["still", "src/index.ts", id, out, "--image-format=png"]
    : ["render", "src/index.ts", id, out, "--codec=h264", `--crf=${proxy ? 26 : 18}`, "--audio-codec=aac", "--audio-bitrate=320k", "--pixel-format=yuv420p",
       ...(proxy ? ["--scale=0.5"] : []), ...(id.endsWith("V2") || id === "DeckFilm" ? ["--gl=angle"] : [])];
  console.log(`\n▶ ${id} → ${path.relative(process.cwd(), out)}`);
  const r = spawnSync(bin, cmd, { cwd: APP, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
  if (id.endsWith("V2") || id === "DeckFilm") {
    const tmp = out.replace(/\.mp4$/, ".tmp.mp4");
    const c = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", out, "-c:v", "copy",
      "-af", "acompressor=threshold=0.125:ratio=2.5:attack=12:release=220:makeup=1.6,alimiter=limit=0.95",
      "-c:a", "aac", "-b:a", "320k", tmp], { stdio: "inherit" });
    if (c.status === 0) fs.renameSync(tmp, out);
  }
}
