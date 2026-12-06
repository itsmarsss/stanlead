// Walks the pitch deck (throwaway copy served by `npx vite --port 5199` in /tmp/deck-video) in headed
// Google Chrome on the real GPU, one continuous take, and writes:
//   video/footage/deck/deck-walk.mp4   (1920x1080, constant FPS, H.264 crf 16)
//   video/footage/deck/schedule.json   (when each {deck, step} began, seconds into the mp4)
// Dwell per step = max(dur + 0.7, 2.2) s from video/audio/deck/steps.json ({deck, step, dur}[]),
// or DWELL (default 3.5 s) when that file or entry is missing; +0.4 s on a slide's first step.
//   node video/capture/deck-walk.mjs [--test]   (--test: 1.2 s dwell, quick harness check)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.DECK_URL ?? "http://localhost:5199/";
const ROOT = path.resolve(new globalThis.URL("..", import.meta.url).pathname);
const OUT = path.join(ROOT, "footage/deck");
const STEPS_JSON = path.join(ROOT, "audio/deck/steps.json");
const FPS = Number(process.env.FPS ?? 60);
const TEST = process.argv.includes("--test");
const DWELL = Number(process.env.DWELL ?? (TEST ? 1.2 : 3.5));
const TMP = "/tmp/deck-walk-frames";
const W = 1920, H = 1080;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(OUT, { recursive: true });

// Deck slides to show (1-based) and their build-step counts (src/slides/*.tsx `steps`).
const ORDER = [[1, 2], [2, 3], [3, 5], [4, 4], [5, 4], [6, 2], [8, 3], [9, 2], [14, 3]];
const audio = existsSync(STEPS_JSON) ? JSON.parse(readFileSync(STEPS_JSON, "utf8")) : null;
const durOf = (deck, step) => audio?.find(x => +x.deck === deck && +x.step === step)?.dur;
const plan = [];
for (const [deck, n] of ORDER) for (let step = 0; step < n; step++) {
  const d = durOf(deck, step);
  const last = deck === 14 && step === n - 1;
  const base = d == null ? DWELL : d === 0 ? 1.6 : last ? d + 1.5 : Math.max(d, 1.6);
  const dwell = base + (step === 0 ? 0.25 : 0);
  plan.push({ deck, step, dwell: +dwell.toFixed(3), audioDur: d ?? null });
}
console.log(`steps.json: ${audio ? "found (" + audio.length + " entries)" : "missing, placeholder " + DWELL + " s"}; ${plan.length} steps, ~${plan.reduce((a, p) => a + p.dwell, 0).toFixed(1)} s`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({
  executablePath: CHROME, headless: false,
  args: [`--window-size=${W},${H + 140}`, "--window-position=0,0", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
    "--hide-scrollbars", "--force-color-profile=srgb", "--disable-infobars", "--no-first-run", "--no-default-browser-check"],
  ignoreDefaultArgs: ["--enable-automation"],
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: "no-preference" });
const page = await ctx.newPage();
page.on("pageerror", e => console.log("[pageerror]", e.message));
await page.addInitScript(() => { const s = document.createElement("style"); s.textContent = "html,body{cursor:none!important;scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}"; const add = () => document.documentElement ? document.documentElement.appendChild(s) : document.addEventListener("DOMContentLoaded", add); add(); });

// Warm up (fonts, shaders, chunks) on every slide we will show, then measure rAF rate.
await page.goto(`${URL}#/1/0`);
await page.waitForLoadState("networkidle").catch(() => {});
const jump = (deck, step) => page.evaluate(([s, st]) => { const c = new BroadcastChannel("bridge-deck"); c.postMessage({ slide: s, step: st }); c.close(); }, [deck - 1, step]);
for (const [deck, n] of ORDER) { await jump(deck, n - 1); await sleep(900); }
const gl = await page.evaluate(() => { const c = document.createElement("canvas").getContext("webgl2"); const d = c?.getExtension("WEBGL_debug_renderer_info"); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : "?"; });
const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
console.log(`renderer: ${gl}; rAF ${fps.toFixed(1)} fps`);
// Back to a clean start: reload at 1/0 so the title entrance plays on camera.
await page.goto("about:blank");

// Recorder.
rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
const cdp = await ctx.newCDPSession(page);
const frames = []; let n = 0;
cdp.on("Page.screencastFrame", async f => {
  const file = path.join(TMP, `f${String(n++).padStart(6, "0")}.jpg`);
  writeFileSync(file, Buffer.from(f.data, "base64"));
  frames.push({ file, ts: f.metadata.timestamp });
  try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch {}
});
await page.goto(`${URL}#/1/0`);
await page.waitForLoadState("networkidle").catch(() => {});
await sleep(300);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 100, everyNthFrame: 1, maxWidth: W, maxHeight: H });
// The title entrance already ran during load; re-enter slide 1 so its entrance is on camera.
await jump(2, 0); await sleep(50);
const marks = [];
for (let i = 0; i < plan.length; i++) {
  const p = plan[i];
  if (i === 0) await jump(1, 0);
  else if (p.step === 0) await jump(p.deck, 0);
  else await page.keyboard.press("ArrowRight");
  marks.push({ ...p, wall: Date.now() / 1000 });
  await sleep(p.dwell * 1000);
}
const hashEnd = await page.evaluate(() => location.hash);
await sleep(200);
await cdp.send("Page.stopScreencast");
await sleep(400);
const tEnd = Date.now() / 1000;
await browser.close();

// Encode: each frame lasts until the next (screencast only sends on change). Start at mark 0 - 0.15 s,
// so the slide-2 flash used to re-trigger the title entrance is trimmed off.
const fr = frames.sort((a, b) => a.ts - b.ts);
const start = marks[0].wall - 0.15;
let first = 0; while (first + 1 < fr.length && fr[first + 1].ts <= start) first++;
const lines = [];
for (let i = first; i < fr.length; i++) {
  const a = Math.max(fr[i].ts, start), b = i + 1 < fr.length ? fr[i + 1].ts : tEnd;
  lines.push(`file '${fr[i].file}'`, `duration ${Math.max(0.001, b - a).toFixed(4)}`);
}
lines.push(`file '${fr[fr.length - 1].file}'`);
writeFileSync(path.join(TMP, "list.txt"), lines.join("\n"));
const out = path.join(OUT, TEST ? "deck-walk-test.mp4" : "deck-walk.mp4");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(TMP, "list.txt"),
  "-vf", `fps=${FPS},scale=${W}:${H}:flags=lanczos,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "16",
  "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), out]);
const dur = +Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", out]).toString()).toFixed(3);
const span = fr[fr.length - 1].ts - fr[first].ts;
const schedule = {
  file: `footage/deck/${path.basename(out)}`, width: W, height: H, fps: FPS, duration: dur,
  source: "pitch deck (/tmp/deck-video, Vite), headed Google Chrome, --use-angle=metal, DPR 1; CDP screencast q100 at real timestamps",
  renderer: gl, rafFps: +fps.toFixed(1), capturedFps: +((fr.length - first) / span).toFixed(1), sourceFrames: fr.length - first,
  dwellRule: "max(dur, 1.6) s per step (dur includes the pause after each line); no-VO step 1.6 s; final step dur + 1.5 s; +0.25 s on a slide's first step; placeholder " + DWELL + " s where steps.json has no entry",
  stepsJson: audio ? "video/audio/deck/steps.json" : null, endHash: hashEnd,
  steps: marks.map(m => ({ deck: m.deck, step: m.step, t: +(m.wall - start).toFixed(3), dwell: m.dwell, audioDur: m.audioDur })),
};
writeFileSync(path.join(OUT, TEST ? "schedule-test.json" : "schedule.json"), JSON.stringify(schedule, null, 2));
console.log(`${out}: ${dur} s, captured ${schedule.capturedFps} fps from ${schedule.sourceFrames} frames; end ${hashEnd}`);
