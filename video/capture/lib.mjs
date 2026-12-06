// Shared helpers for capture.mjs: a clean Chromium page, a fake cursor with eased moves and a
// click ripple, and a high-quality frame recorder (CDP Page.startScreencast → JPEG frames with
// their real timestamps → constant-frame-rate H.264 via ffmpeg).
import { chromium } from "playwright";
import { mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

export const BASE = process.env.BRIDGE_URL ?? "http://localhost:3317";
export const OUT = path.resolve(new URL("../footage", import.meta.url).pathname);
export const STILLS = path.join(OUT, "stills");
export const TMP = "/tmp/bridge-video-frames";
export const FPS = Number(process.env.FPS ?? 60);

export const DESKTOP = { viewport: { width: 1536, height: 864 }, deviceScaleFactor: 2, out: { width: 2560, height: 1440 } };
export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: false, out: { width: 1170, height: 2532 } };

const sleep = ms => new Promise(r => setTimeout(r, ms));
export { sleep };

// Injected on every document: hides scrollbars and draws the fake cursor + ripple layer.
const INIT = `(() => {
  const css = \`
    html, body { scrollbar-width: none !important; }
    ::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
    #__cur { position: fixed; left: 0; top: 0; width: 28px; height: 28px; z-index: 2147483647; pointer-events: none;
      transform: translate(-100px, -100px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.28)) drop-shadow(0 0 1px rgba(0,0,0,.25)); transition: opacity .3s; }
    #__cur.hidden { opacity: 0; }
    .__rip { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px;
      border-radius: 50%; background: rgba(99,85,255,.28); border: 2px solid rgba(99,85,255,.55);
      animation: __rip .55s cubic-bezier(.2,.7,.3,1) forwards; }
    @keyframes __rip { from { transform: scale(.2); opacity: 1 } to { transform: scale(1.25); opacity: 0 } }
    nextjs-portal { display: none !important; }
  \`;
  const add = () => {
    if (document.getElementById('__cur')) return;
    const st = document.createElement('style'); st.textContent = css; document.documentElement.appendChild(st);
    const c = document.createElement('div'); c.id = '__cur';
    if (window.__touch) { c.style.width = c.style.height = '36px'; c.innerHTML = '<div style="width:36px;height:36px;border-radius:50%;background:rgba(19,31,96,.22);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 8px rgba(0,0,0,.25)"></div>'; } else
    c.innerHTML = '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M5 3.2v19.6l5.1-4.9 3.4 7.6 3.3-1.5-3.3-7.4h7.1z" fill="#131F60" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    const p = window.__curPos || JSON.parse(sessionStorage.getItem('__curPos') || 'null');
    if (p) c.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    if (window.__curHidden) c.classList.add('hidden');
  };
  window.__curSet = (x, y) => {
    const c = document.getElementById('__cur'); if (!c) return;
    window.__curPos = { x, y }; try { sessionStorage.setItem('__curPos', JSON.stringify({ x, y })); } catch {}
    c.style.transform = window.__touch ? 'translate(' + (x - 18) + 'px,' + (y - 18) + 'px)' : 'translate(' + (x - 4) + 'px,' + (y - 2) + 'px)';
  };
  window.__curMove = (x0, y0, x1, y1, ms) => new Promise(res => {
    const t0 = performance.now();
    const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
    // A gentle arc, like a hand.
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, bow = Math.min(60, len * .12);
    const nx = -dy / len, ny = dx / len;
    const step = now => {
      const t = Math.min(1, (now - t0) / ms), e = ease(t), arc = Math.sin(Math.PI * e) * bow;
      window.__curSet(x0 + dx * e + nx * arc, y0 + dy * e + ny * arc);
      if (t < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
  window.__ripple = (x, y) => {
    const r = document.createElement('div'); r.className = '__rip'; r.style.left = x + 'px'; r.style.top = y + 'px';
    document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700);
  };
  if (document.documentElement) add();
  document.addEventListener('DOMContentLoaded', add);
  new MutationObserver(() => { if (!document.getElementById('__cur') && document.body) add(); }).observe(document, { childList: true, subtree: true });
})();`;

export async function launch(dsf = 2, extra = []) {
  // --force-device-scale-factor: CDP screencast frames otherwise come at CSS size, ignoring the emulated DPR.
  return chromium.launch({ headless: true, args: [`--force-device-scale-factor=${dsf}`, "--hide-scrollbars", "--force-color-profile=srgb", "--font-render-hinting=none", ...extra] });
}

export async function newPage(browser, kind, { cursor = true } = {}) {
  const ctx = await browser.newContext({
    viewport: kind.viewport, deviceScaleFactor: kind.deviceScaleFactor, isMobile: !!kind.isMobile, hasTouch: !!kind.hasTouch,
    colorScheme: "light", reducedMotion: "no-preference", locale: "en-US", timezoneId: "America/Toronto",
    ...(kind.isMobile ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" } : {}),
  });
  if (cursor && kind.isMobile) await ctx.addInitScript("window.__touch = true;");
  if (cursor) await ctx.addInitScript(INIT);
  else await ctx.addInitScript(`(() => { const s = document.createElement('style'); s.textContent = 'html,body{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}nextjs-portal{display:none!important}'; const add = () => document.documentElement && document.documentElement.appendChild(s); add(); })();`);
  const page = await ctx.newPage();
  page.__cur = { x: kind.viewport.width * 0.62, y: kind.viewport.height * 0.78 };
  page.__kind = kind;
  return page;
}

// ---- cursor ----

export async function cursorAt(page, x, y) {
  page.__cur = { x, y };
  await page.evaluate(([x, y]) => window.__curSet?.(x, y), [x, y]);
  await page.mouse.move(x, y);
}

export async function moveTo(page, x, y, ms) {
  const { x: x0, y: y0 } = page.__cur;
  const d = Math.hypot(x - x0, y - y0);
  const dur = ms ?? Math.max(450, Math.min(1100, 300 + d * 0.9));
  await page.evaluate(([a, b, c, e, f]) => window.__curMove?.(a, b, c, e, f), [x0, y0, x, y, dur]);
  page.__cur = { x, y };
  await page.mouse.move(x, y, { steps: 4 });
}

export async function centerOf(page, locator, { dx = 0, dy = 0 } = {}) {
  await locator.waitFor({ state: "visible" });
  const b = await locator.boundingBox();
  if (!b) throw new Error("no box for " + locator);
  return { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy };
}

// Glide to a locator, pause on it (~0.8 s), click with a ripple. Returns the click time (s) in the recording.
export async function clickOn(page, locator, rec, { pause = 800, after = 0, dx = 0, dy = 0, ms } = {}) {
  const p = await centerOf(page, locator, { dx, dy });
  await moveTo(page, p.x, p.y, ms);
  await sleep(pause);
  const t = rec ? rec.now() : 0;
  await page.evaluate(([x, y]) => window.__ripple?.(x, y), [p.x, p.y]);
  await page.mouse.down(); await sleep(70); await page.mouse.up();
  if (after) await sleep(after);
  return t;
}

export async function hideCursor(page, hidden = true) {
  await page.evaluate(h => { window.__curHidden = h; document.getElementById('__cur')?.classList.toggle('hidden', h); }, hidden);
}

// Types like a person: steady with small jitter.
export async function typeHuman(page, text, cps = 16) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await sleep(1000 / cps * (0.7 + Math.random() * 0.6));
  }
}

// Smooth scroll of the window (or an element) by dy over ms.
export async function smoothScroll(page, dy, ms = 1200, selector) {
  await page.evaluate(([dy, ms, sel]) => new Promise(res => {
    const el = sel ? document.querySelector(sel) : null;
    const get = () => el ? el.scrollTop : window.scrollY;
    const set = v => el ? (el.scrollTop = v) : window.scrollTo(0, v);
    const y0 = get(), t0 = performance.now();
    const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
    const step = now => { const t = Math.min(1, (now - t0) / ms); set(y0 + dy * ease(t)); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  }), [dy, ms, selector ?? null]);
}

// ---- recorder ----

export class Recorder {
  constructor(page, name) {
    this.page = page; this.name = name; this.frames = []; this.marks = {}; this.dir = path.join(TMP, name);
  }
  async start() {
    rmSync(this.dir, { recursive: true, force: true }); mkdirSync(this.dir, { recursive: true });
    this.cdp = await this.page.context().newCDPSession(this.page);
    const k = this.page.__kind;
    this.n = 0;
    this.cdp.on("Page.screencastFrame", async f => {
      const i = this.n++;
      const file = path.join(this.dir, `f${String(i).padStart(6, "0")}.jpg`);
      writeFileSync(file, Buffer.from(f.data, "base64"));
      this.frames.push({ file, ts: f.metadata.timestamp });
      try { await this.cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch {}
    });
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg", quality: 95, everyNthFrame: 1,
      maxWidth: k.viewport.width * k.deviceScaleFactor, maxHeight: k.viewport.height * k.deviceScaleFactor,
    });
    this.t0 = Date.now() / 1000;
    await sleep(300);
  }
  now() { return +(Date.now() / 1000 - this.t0).toFixed(2); }
  mark(name) { this.marks[name] = this.now(); return this.marks[name]; }
  // Marks a still; written after the take from the nearest full-resolution frame (no hitch).
  still(label) { (this.stills ??= []).push({ label, t: Date.now() / 1000 }); }
  writeStills() {
    mkdirSync(STILLS, { recursive: true });
    const fr = this.frames.slice().sort((a, b) => a.ts - b.ts);
    const out = [];
    for (const s of this.stills ?? []) {
      let f = fr[0];
      for (const x of fr) if (x.ts <= s.t + 0.05) f = x;
      const file = path.join(STILLS, /^S\d\d_/.test(s.label) ? `${s.label}.png` : `${this.name}_${s.label}.png`);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", f.file, file]);
      out.push(file);
    }
    return out;
  }
  async stop() {
    await sleep(150);
    await this.cdp.send("Page.stopScreencast");
    await sleep(300);
    this.t1 = Date.now() / 1000;
  }
  // Frames → constant-rate MP4. Each frame lasts until the next one (CDP only sends on change).
  encode({ out, speed = 1, trimStart = 0 } = {}) {
    const k = this.page.__kind;
    const fr = this.frames.slice().sort((a, b) => a.ts - b.ts);
    if (!fr.length) throw new Error("no frames for " + this.name);
    // Map wall clock to frame clock: CDP timestamps are seconds since epoch.
    const offset = fr[0].ts - this.t0;   // when the first frame arrived, on our clock
    const lines = [];
    for (let i = 0; i < fr.length; i++) {
      const next = i + 1 < fr.length ? fr[i + 1].ts : this.t1;
      const dur = Math.max(0.001, (next - fr[i].ts) / speed);
      lines.push(`file '${fr[i].file}'`, `duration ${dur.toFixed(4)}`);
    }
    lines.push(`file '${fr[fr.length - 1].file}'`);
    const list = path.join(this.dir, "list.txt");
    writeFileSync(list, lines.join("\n"));
    const file = out ?? path.join(OUT, `${this.name}.mp4`);
    const vf = [`fps=${FPS}`, `scale=${k.out.width}:${k.out.height}:flags=lanczos`, "format=yuv420p"].join(",");
    const lead = Math.max(0, offset) / speed;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
      "-vf", (lead > 0.01 ? `tpad=start_duration=${lead.toFixed(3)}:start_mode=clone,` : "") + vf,
      ...(trimStart ? ["-ss", String(trimStart)] : []),
      "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-pix_fmt", "yuv420p",
      "-movflags", "+faststart", "-r", String(FPS), file]);
    const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]).toString().trim());
    console.log(`  ${this.name}: ${fr.length} source frames over ${dur.toFixed(1)} s (${(fr.length / dur).toFixed(1)} fps captured)`);
    return { file, duration: +dur.toFixed(2), frames: fr.length };
  }
}

export function cleanTmp() { rmSync(TMP, { recursive: true, force: true }); }
export function listDir(d) { try { return readdirSync(d); } catch { return []; } }
