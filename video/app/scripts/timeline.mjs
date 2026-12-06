#!/usr/bin/env node
// Prints every cut's segment table: start, length, VO source, footage source. `pnpm timeline`
import { loadTimeline } from "./load-timeline.mjs";

const tl = await loadTimeline();
const fmt = (f) => { const s = f / tl.FPS; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`; };
for (const id of Object.keys(tl.CUTS)) {
  let b;
  try { b = tl.buildCut(id); } catch (e) { console.log(`\n${id}: ERROR ${e.message}`); continue; }
  console.log(`\n${id}  ${b.cut.width}×${b.cut.height}  ${fmt(b.frames)} (${b.frames} f)`);
  for (const s of b.segments) {
    const vo = s.vo ? `vo ${s.vo.file}${s.voEstimated ? " (words estimated)" : ""}` : (s.shot.vo ? "vo: placeholder (script target)" : "");
    const clips = s.clips.map((c) => `${c.def.id}:${c.file ? `${c.srcIn.toFixed(1)}–${c.srcOut?.toFixed(1)}s @${c.rate}×, ${c.moments.length} moments` : "placeholder"}`).join(" | ");
    console.log(`  ${fmt(s.from)}  ${String((s.frames / tl.FPS).toFixed(2)).padStart(5)}s  ${s.shot.id.padEnd(4)} ${s.transitionIn.padEnd(8)} ${s.shot.name.padEnd(36)} ${vo} ${clips}`);
  }
}
