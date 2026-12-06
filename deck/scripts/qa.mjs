// Deck QA: audits every build step of every slide in real Chrome on the GPU (60 fps, like the
// presenting laptop), and writes a report plus images to /tmp/deckqa.
//
//   node scripts/qa.mjs                 all slides, all checks
//   node scripts/qa.mjs 4 9             only slides 4 and 9 (1-based)
//   SKIP=film,views node scripts/qa.mjs skip filmstrips / viewport comparison
//
// Checks, per slide and step:
//   layout   visible text outside the frame (error) or outside the 64 px safe area (warn);
//            text clipped by an overflow:hidden ancestor (error); text boxes overlapping (warn);
//            text under 20 px (warn); console errors.
//   reverse  walk forward, then back: each step's settled frame must match its forward frame.
//   views    each settled frame at 1440x900, 1280x800, 2560x1440 and 1366x768 (letterboxed)
//            must match the 1920x1080 frame once scaled; a mismatch means something lays out
//            in screen pixels instead of the 1920x1080 frame (e.g. 3D labels).
//   film     frames at 0.1 to 2.4 s after each click, tiled into a strip, to review motion.
// Needs `pnpm dev` running and ImageMagick (`magick`) on PATH.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";

const URL = process.env.DECK_URL ?? "http://localhost:5174/";
const OUT = process.env.OUT ?? "/tmp/deckqa";
const SETTLE = +(process.env.SETTLE_MS ?? 2600);
const SKIP = new Set((process.env.SKIP ?? "").split(",").filter(Boolean));
const VIEWS = [[1440, 900], [1280, 800], [2560, 1440], [1366, 768]];
const FILM = [100, 250, 450, 700, 1000, 1500, 2400];
const DIFF_WARN = +(process.env.DIFF_WARN ?? 0.045);   // normalised RMSE; idle motion sits below ~0.02

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] });

async function open(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(e.message));
  return { page, errors };
}

const go = async (page, slide, step) => {
  await page.goto("about:blank");
  await page.goto(`${URL}#/${slide}/${step}`);
  await page.waitForFunction(() => window.__deck, null, { timeout: 15000 });
};

async function frameShot(page, file) {
  const box = await page.locator("[data-frame]").boundingBox();
  await page.screenshot({ path: file, clip: box });
  if (box.width !== 1920) execFileSync("magick", [file, "-resize", "1920x1080!", file]);
}

const rmse = (a, b) => {
  try { execFileSync("magick", ["compare", "-metric", "RMSE", a, b, "null:"], { stdio: "pipe" }); return 0; }
  catch (e) { const m = String(e.stderr).match(/\(([\d.e-]+)\)/); return m ? +m[1] : 1; }
};

// Runs in the page: every visible text element, in 1920x1080 frame coordinates.
const LAYOUT = () => {
  const frame = document.querySelector("[data-frame]").getBoundingClientRect();
  const s = frame.width / 1920;
  const toFrame = r => ({ x: (r.left - frame.left) / s, y: (r.top - frame.top) / s, w: r.width / s, h: r.height / s });
  const opacity = el => { let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const layer = document.querySelector("[data-layer]");
  const texts = [];
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.data.trim()) continue;
    const el = n.parentElement;
    if (!el || el.closest("svg") && !(el instanceof SVGTextElement)) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const op = opacity(el);
    if (op < 0.35) continue;
    // Clipped by an overflow-hiding ancestor (other than the frame itself)?
    let clipped = null, hiddenByClip = false;
    for (let a = el.parentElement; a && a !== layer; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (/(hidden|clip)/.test(acs.overflow + acs.overflowX + acs.overflowY)) {
        const ar = a.getBoundingClientRect();
        if (ar.width < 2 || ar.height < 2) { hiddenByClip = true; break; }
        const m = acs.overflow === "clip" ? (parseFloat(acs.overflowClipMargin) || 0) : 0;
        const L = ar.left - m, R = ar.right + m, T = ar.top - m, B = ar.bottom + m;
        if (r.right <= L || r.left >= R || r.bottom <= T || r.top >= B) { hiddenByClip = true; break; }
        // Glyph ink, not the font's full line box: allow the 12% of the line box above and below.
        const pad = r.height * 0.12;
        const dx = Math.max(L - r.left, r.right - R), dy = Math.max(T - (r.top + pad), (r.bottom - pad) - B);
        if (dx > 2 || dy > 2) clipped = `${Math.round(Math.max(dx, dy) / s)}px`;
        break;
      }
    }
    if (hiddenByClip) continue;
    const fs = parseFloat(cs.fontSize) * (el instanceof SVGElement ? (el.getScreenCTM()?.a ?? s) / s : 1);
    texts.push({ text: n.data.trim().slice(0, 48), box: toFrame(r), fs: Math.round(fs), op: +op.toFixed(2), clipped,
      el: el.className && typeof el.className === "string" ? el.className.split(" ")[0] : el.tagName.toLowerCase() });
  }
  return texts;
};

function judge(texts) {
  const out = [];
  const SAFE = 64;
  for (const t of texts) {
    const { x, y, w, h } = t.box;
    if (x < -1 || y < -1 || x + w > 1921 || y + h > 1081) out.push(["error", `off-frame: "${t.text}" at ${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)}`]);
    else if (x < SAFE - 1 || y < SAFE - 1 || x + w > 1920 - SAFE + 1 || y + h > 1080 - SAFE + 1) out.push(["warn", `outside safe area: "${t.text}" at ${Math.round(x)},${Math.round(y)}–${Math.round(x + w)},${Math.round(y + h)}`]);
    if (t.clipped) out.push(["error", `clipped by ${t.clipped}: "${t.text}"`]);
    if (t.fs && t.fs < 20) out.push(["warn", `small text ${t.fs}px: "${t.text}"`]);
  }
  // Overlaps between different text runs (ignore runs in the same element, i.e. wrapped lines).
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i].box, b = texts[j].box;
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ix <= 2 || iy <= 2) continue;
    // Stops tucked into the word before them (deck/typo.ts) overlap it by design.
    if (/^[.,]$/.test(texts[i].text) || /^[.,]$/.test(texts[j].text)) continue;
    const frac = (ix * iy) / Math.min(a.w * a.h, b.w * b.h);
    if (frac > 0.2) out.push(["warn", `overlap ${Math.round(frac * 100)}%: "${texts[i].text}" × "${texts[j].text}"`]);
  }
  return out;
}

const report = [];
const { page, errors } = await open(1920, 1080);
await go(page, 1, 0);
const deck = await page.evaluate(() => window.__deck.slides);
const only = process.argv.slice(2).map(Number).filter(Boolean);
const which = deck.map((d, i) => i + 1).filter(n => !only.length || only.includes(n));

for (const n of which) {
  const def = deck[n - 1];
  const dir = `${OUT}/${n}`;
  mkdirSync(dir, { recursive: true });
  const entry = { slide: n, id: def.id, title: def.title, steps: def.steps, issues: [] };
  errors.length = 0;

  // Forward walk with filmstrips, layout audit at each settled step.
  await go(page, n, 0);
  for (let step = 0; step < def.steps; step++) {
    if (step > 0) {
      await page.keyboard.press("ArrowRight");
      if (!SKIP.has("film")) {
        const t0 = Date.now(), frames = [];
        for (const t of FILM) {
          await page.waitForTimeout(Math.max(0, t - (Date.now() - t0)));
          const f = `${dir}/film-${step}-${t}.png`;
          await frameShot(page, f);
          frames.push(f);
        }
        execFileSync("magick", [...frames, "-resize", "480x270", "-bordercolor", "#888", "-border", "3", "+append", `${dir}/film-${step}.png`]);
        frames.forEach(f => rmSync(f));
      }
    }
    await page.waitForTimeout(SETTLE);
    await frameShot(page, `${dir}/fwd-${step}.png`);
    for (const [lvl, msg] of judge(await page.evaluate(LAYOUT))) entry.issues.push({ step, check: "layout", lvl, msg });
  }
  // Entrance filmstrip for step 0 (fresh arrival from the previous slide).
  if (!SKIP.has("film") && n > 1) {
    await go(page, n - 1, deck[n - 2].steps - 1);
    await page.waitForTimeout(SETTLE);
    await page.keyboard.press("ArrowRight");
    const t0 = Date.now(), frames = [];
    for (const t of FILM) {
      await page.waitForTimeout(Math.max(0, t - (Date.now() - t0)));
      const f = `${dir}/film-0-${t}.png`;
      await frameShot(page, f);
      frames.push(f);
    }
    execFileSync("magick", [...frames, "-resize", "480x270", "-bordercolor", "#888", "-border", "3", "+append", `${dir}/film-0.png`]);
    frames.forEach(f => rmSync(f));
  }

  // Reverse walk: from the last step back to 0, compare with the forward frames.
  if (!SKIP.has("reverse") && def.steps > 1) {
    await go(page, n, def.steps - 1);
    await page.waitForTimeout(SETTLE);
    for (let step = def.steps - 2; step >= 0; step--) {
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(SETTLE);
      const f = `${dir}/back-${step}.png`;
      await frameShot(page, f);
      const d = rmse(f, `${dir}/fwd-${step}.png`);
      if (d > DIFF_WARN) entry.issues.push({ step, check: "reverse", lvl: "warn", msg: `stepping back differs from forward (rmse ${d.toFixed(3)}) — see ${f}` });
    }
  }
  for (const e of new Set(errors)) entry.issues.push({ step: "-", check: "console", lvl: "error", msg: e.slice(0, 200) });
  report.push(entry);
  console.log(`slide ${n} ${def.id}: ${entry.issues.length} issues`);
}
await page.close();

// Other window shapes: settled frames must match 1920x1080.
if (!SKIP.has("views")) {
  for (const [w, h] of VIEWS) {
    const { page: p, errors: errs } = await open(w, h);
    for (const n of which) {
      const def = deck[n - 1], entry = report.find(r => r.slide === n);
      for (let step = 0; step < def.steps; step++) {
        await go(p, n, step);
        await p.waitForTimeout(SETTLE);
        const f = `${OUT}/${n}/view-${w}x${h}-${step}.png`;
        await frameShot(p, f);
        const d = rmse(f, `${OUT}/${n}/fwd-${step}.png`);
        if (d > DIFF_WARN) entry.issues.push({ step, check: `view ${w}x${h}`, lvl: "warn", msg: `differs from 1920x1080 (rmse ${d.toFixed(3)}) — see ${f}` });
        for (const [lvl, msg] of judge(await p.evaluate(LAYOUT))) if (lvl === "error") entry.issues.push({ step, check: `layout ${w}x${h}`, lvl, msg });
      }
    }
    for (const e of new Set(errs)) report[0].issues.push({ step: "-", check: `console ${w}x${h}`, lvl: "error", msg: e.slice(0, 200) });
    await p.close();
    console.log(`views ${w}x${h} done`);
  }
}
await browser.close();

for (const r of report) {
  const groups = new Map();
  for (const i of r.issues) {
    const m = i.msg.match(/^(.*?): "(.*)"( at .*)?$/);
    const key = m ? `${i.step}|${i.check}|${i.lvl}|${m[1]}` : `${i.step}|${i.check}|${i.lvl}|${i.msg}`;
    const g = groups.get(key) ?? { ...i, texts: [] };
    if (m) g.texts.push(m[2]); else g.msg = i.msg;
    if (m) g.kind = m[1];
    groups.set(key, g);
  }
  r.issues = [...groups.values()].map(g => g.kind ? { ...g, msg: `${g.kind}: "${g.texts.slice(0, 8).join(" | ")}"${g.texts.length > 8 ? ` +${g.texts.length - 8}` : ""}` } : g);
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
const md = report.map(r => [`## ${r.slide}. ${r.title} (${r.id}, ${r.steps} steps) — ${r.issues.length} issues`,
  ...r.issues.map(i => `- [${i.lvl}] s${i.step} ${i.check}: ${i.msg}`)].join("\n")).join("\n\n");
writeFileSync(`${OUT}/report.md`, md + "\n");
console.log(`\n${OUT}/report.md`);
