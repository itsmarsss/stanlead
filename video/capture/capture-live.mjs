// S16-live: ONE real live run (real search, real pages, real model), for the "works live" beat.
// Not part of capture-all.sh: it needs API keys and spends real calls. Run by hand:
//
//   bash video/capture/setup-live.sh        # copy of the app on :3318 with the repo's .env.local, ALLOW_MOCK=0
//   node video/capture/capture-live.mjs
//   pkill -f "next start -p 3318"
//
// Every person name, initial, photo, company name, quote and source domain is blurred with CSS before
// recording (real people can show up in a live run). Readable: structure, the goal (generic), the
// progress line, the honesty counter. A wall-clock overlay sits top-right.
import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { OUT, FPS, DESKTOP, launch, newPage, Recorder, sleep, cursorAt, clickOn, moveTo, typeHuman, hideCursor } from "./lib.mjs";

const BASE = process.env.LIVE_URL ?? "http://localhost:3318";
const MANIFEST = path.join(OUT, "manifest.json");
const MAX_S = Number(process.env.MAX_S ?? 240);

const BLUR = `
  [role=tab][data-target] span, [role=tab][data-target] img { filter: blur(7px) !important; }
  [data-person] span, [data-person] img, [data-person] svg { filter: blur(7px) !important; }
  [data-orbit] h2, [data-orbit] p, [data-orbit] .text-4xl, [data-orbit] img, [data-orbit-list] p, [data-orbit-list] h3, [data-orbit-list] img { filter: blur(7px) !important; }
  [data-orbit] [role=dialog] { filter: blur(7px) !important; }
  section[aria-label="Research feed"] li, section[aria-label="Research feed"] img { filter: blur(7px) !important; }
  main .rise.flex-wrap > span:not(:first-child) { filter: blur(7px) !important; }   /* "Looking for <roles> at places like <orgs>" */
  aside li, aside ul button span, [data-known-path] { filter: blur(7px) !important; }
  [role=tooltip] { display: none !important; }
  #__clock { position: fixed; top: 6px; right: 10px; z-index: 2147483647; pointer-events: none;
    font: 600 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #fff; background: rgba(19,31,96,.88);
    padding: 5px 8px; border-radius: 6px; letter-spacing: .02em; font-variant-numeric: tabular-nums; }
`;
const CLOCK = `(() => {
  if (document.getElementById('__clock')) return;
  const c = document.createElement('div'); c.id = '__clock'; document.documentElement.appendChild(c);
  const t0 = Date.now();
  const tick = () => {
    const d = new Date(), p = n => String(n).padStart(2, '0'), s = Math.floor((Date.now() - t0) / 1000);
    c.textContent = 'LIVE  ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '  ·  +' + p(Math.floor(s / 60)) + ':' + p(s % 60);
  };
  tick(); setInterval(tick, 250);
})();`;

const browser = await launch(2);
const page = await newPage(browser, DESKTOP);
await page.goto(`${BASE}/?live=1`);
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload();
await page.getByRole("button", { name: "Find who can say yes" }).waitFor();
await page.addStyleTag({ content: BLUR });
// Fictional persona, generic goal, no link.
await page.fill("textarea[name=goal]", process.env.LIVE_GOAL ?? "Land a paid brand deal with an indie skincare brand");
await page.fill("input[name=name]", "Kay Brooks");
await page.fill("input[name=about]", "Beauty creator, 40k on YouTube");
await sleep(500);
await cursorAt(page, 1300, 760);
await hideCursor(page);

const r = new Recorder(page, "S16-live");
const tWall0 = Date.now();
await page.getByRole("button", { name: "Find who can say yes" }).click();
await page.waitForURL(/run=/, { timeout: 30000 }).catch(() => {});
await page.addStyleTag({ content: BLUR });
await page.evaluate(CLOCK);
await r.start();
r.mark("submitted");
const runId = new URL(page.url()).searchParams.get("run");
const stats = async () => (await page.locator('section[aria-label="Honesty counter"] p.sr-only').first().textContent().catch(() => "")) ?? "";
let firstChip = false;
const end = Date.now() + MAX_S * 1000;
while (Date.now() < end) {
  if (!firstChip && (await page.locator("[data-person]").count()) > 0) { firstChip = true; r.mark("first-orbit-chip"); }
  if (await page.getByRole("button", { name: /Show me how to earn a link|Find my path/ }).isVisible().catch(() => false)
      && !(await page.getByText(/Step \d of 4/).isVisible().catch(() => false))) { r.mark("research-done"); break; }
  await sleep(250);
}
const elapsed = +((Date.now() - tWall0) / 1000).toFixed(1);
await sleep(2500);
r.still("end");
await r.stop();
const o = r.encode({ out: path.join(OUT, "S16-live.mp4") });
r.writeStills();
const final = await stats();
rmSync(r.dir, { recursive: true, force: true });

const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { shots: {} };
manifest.shots["S16-live"] = {
  file: "footage/S16-live.mp4", width: DESKTOP.out.width, height: DESKTOP.out.height, fps: FPS, duration: o.duration,
  timestamps: r.marks, runId, elapsedSecondsSubmitToResearchDone: r.marks["research-done"] ? elapsed : null,
  finishedWithinCap: !!r.marks["research-done"], finalCounters: final.trim(),
  source: "ONE real live run (?live=1, ALLOW_MOCK=0, real keys, fresh cache) in a throwaway copy of the app",
  speed: "real time, unsped (speed it up in the edit with an 'N× speed' badge; the clock overlay shows real wall time)",
  description: `Live run for "${process.env.LIVE_GOAL ?? "Land a paid brand deal with an indie skincare brand"}" as a fictional persona (Kay Brooks, no link). Orbit fills and the honesty counter ticks up. Every person name, initial/photo, company name, quote and source domain is blurred (7px CSS blur applied before recording); the goal, progress line, structure and counters stay readable. Top-right overlay: 'LIVE hh:mm:ss · +mm:ss' = wall clock and time since the first frame.`,
};
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest.shots["S16-live"], null, 1));
await browser.close();
