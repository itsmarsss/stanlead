// WCAG AA check for the palette (dev/brand/palette.md, the one source of truth). Reads the token
// table from palette.md, composites translucent tokens over --surface, and checks every
// text/background pair the app uses, in both themes. Also checks that app/globals.css defines
// the same values. Run: corepack pnpm tsx scripts/contrast.ts (exits 1 on any failure).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export type Theme = "light" | "dark";
type RGBA = [number, number, number, number];
export type Palette = Record<Theme, Record<string, string>>;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// [text, background, minimum ratio]. 4.5 for body text, 3 for large text and UI (rings, fills).
export const PAIRS: [string, string, number][] = [
  ["--ink", "--bg", 4.5], ["--ink", "--surface", 4.5], ["--ink", "--soft", 4.5], ["--ink", "--accent-soft", 4.5],
  ["--muted", "--bg", 4.5], ["--muted", "--surface", 4.5], ["--muted", "--soft", 4.5], ["--muted", "--accent-soft", 4.5],
  ["--accent-text", "--bg", 4.5], ["--accent-text", "--surface", 4.5], ["--accent-text", "--soft", 4.5], ["--accent-text", "--accent-soft", 4.5],
  ["--on-accent", "--accent", 4.5], ["--on-accent", "--accent-strong", 4.5],
  ["--bg", "--ink", 4.5],                              // tooltips and the "You" node: inverted
  ["--ok", "--ok-soft", 4.5], ["--ok", "--surface", 4.5],
  ["--warn", "--warn-soft", 4.5], ["--warn", "--surface", 4.5],
  ["--err", "--surface", 4.5], ["--err", "--bg", 4.5],
  ["--accent", "--bg", 3], ["--accent", "--surface", 3],  // focus rings, selected borders, fills
];

export function parsePalette(md: string): Palette {
  const out: Palette = { light: {}, dark: {} };
  for (const line of md.split("\n")) {
    const cells = line.split("|").map(c => c.trim());
    if (cells.length < 5 || !cells[1].startsWith("`--")) continue;
    const names = [...cells[1].matchAll(/`(--[\w-]+)`/g)].map(m => m[1]);
    const vals = (c: string) => [...c.matchAll(/`([^`]+)`/g)].map(m => m[1]);
    const light = vals(cells[2]), dark = vals(cells[3]);
    names.forEach((n, i) => { out.light[n] = light[i]; out.dark[n] = dark[i]; });
  }
  return out;
}

export function parseColor(c: string): RGBA {
  const s = c.trim();
  const hex = s.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgb = s.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/i);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] : 1];
  throw new Error(`Unreadable colour: ${c}`);
}

function over(fg: RGBA, bg: RGBA): RGBA {
  const a = fg[3];
  return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat(1) as RGBA;
}

function lum([r, g, b]: RGBA) {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function ratio(fg: RGBA, bg: RGBA) {
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

export type Result = { theme: Theme; fg: string; bg: string; ratio: number; min: number; ok: boolean };

export function check(p: Palette): Result[] {
  const res: Result[] = [];
  for (const theme of ["light", "dark"] as const) {
    const t = p[theme];
    const surface = parseColor(t["--surface"]);
    // A translucent token sits on a surface (cards, panels), its usual ground.
    const solid = (n: string) => { const c = parseColor(t[n]); return c[3] < 1 ? over(c, surface) : c; };
    for (const [fg, bg, min] of PAIRS) {
      const r = ratio(over(parseColor(t[fg]), solid(bg)), solid(bg));
      res.push({ theme, fg, bg, ratio: Math.round(r * 100) / 100, min, ok: r >= min });
    }
  }
  return res;
}

// The values app/globals.css gives each palette token: :root (light) and [data-theme="dark"].
export function cssTokens(css: string): Palette {
  const block = (re: RegExp) => {
    const m = css.match(re); if (!m) throw new Error(`No block for ${re}`);
    return Object.fromEntries([...m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(x => [x[1], x[2].trim()]));
  };
  return { light: block(/^:root \{([^}]*)\}/m), dark: block(/^:root\[data-theme="dark"\] \{([^}]*)\}/m) };
}

export function load() {
  return {
    palette: parsePalette(readFileSync(join(ROOT, "dev/brand/palette.md"), "utf8")),
    css: cssTokens(readFileSync(join(ROOT, "app/globals.css"), "utf8")),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { palette, css } = load();
  let bad = 0;
  for (const r of check(palette)) {
    if (!r.ok) bad++;
    console.log(`${r.ok ? "pass" : "FAIL"}  ${r.theme.padEnd(5)}  ${r.fg} on ${r.bg}`.padEnd(54) + `${r.ratio.toFixed(2)}:1 (min ${r.min})`);
  }
  for (const theme of ["light", "dark"] as const)
    for (const [n, v] of Object.entries(palette[theme]))
      if ((css[theme][n] ?? "").toLowerCase() !== v.toLowerCase()) { bad++; console.log(`DRIFT ${theme} ${n}: palette.md ${v}, globals.css ${css[theme][n]}`); }
  console.log(bad ? `${bad} problem(s)` : "All pairs pass AA; globals.css matches palette.md.");
  process.exit(bad ? 1 : 0);
}
