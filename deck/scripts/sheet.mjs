// Tiles screenshots into one contact sheet per slide, for reviewing every build at once.
//   node scripts/sheet.mjs /tmp/deckshots/audit 1 2 6   → shot.mjs output (N-S.png) → sheet-1.png …
//   node scripts/sheet.mjs /tmp/deckqa 4 --qa            → qa.mjs output (N/fwd-S.png) → sheet-4.png
// Needs ImageMagick (`magick`) on PATH.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";

const args = process.argv.slice(2);
const qa = args.includes("--qa");
const [dir, ...slides] = args.filter(a => a !== "--qa");
for (const s of slides) {
  const from = qa ? `${dir}/${s}` : dir;
  if (!existsSync(from)) continue;
  const re = qa ? /^fwd-(\d+)\.png$/ : new RegExp(`^${s}-(\\d+)\\.png$`);
  const shots = readdirSync(from).filter(f => re.test(f))
    .sort((a, b) => +a.match(re)[1] - +b.match(re)[1]).map(f => `${from}/${f}`);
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
