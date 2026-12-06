// Tiles shot.mjs output into one contact sheet per slide, for reviewing every build at once.
//   node scripts/sheet.mjs /tmp/deckshots/audit 1 2 6   → /tmp/deckshots/audit/sheet-1.png …
// Needs ImageMagick (`magick`) on PATH.
import { execFileSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";

const [dir, ...slides] = process.argv.slice(2);
for (const s of slides) {
  const shots = readdirSync(dir).filter(f => new RegExp(`^${s}-\\d+\\.png$`).test(f))
    .sort((a, b) => +a.split(/[-.]/)[1] - +b.split(/[-.]/)[1]).map(f => `${dir}/${f}`);
  if (!shots.length) continue;
  const rows = [];
  for (let i = 0; i < shots.length; i += 3) {
    const row = `${dir}/.row-${s}-${i}.png`;
    execFileSync("magick", [...shots.slice(i, i + 3), "-resize", "640x360", "-bordercolor", "#888", "-border", "4", "+append", row]);
    rows.push(row);
  }
  const out = `${dir}/sheet-${s}.png`;
  execFileSync("magick", [...rows, "-background", "#888", "-append", out]);
  rows.forEach(r => rmSync(r));
  console.log(out);
}
