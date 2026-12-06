// v2 (StanLead) mock-mode proof inserts: P1-orbit, P3-results, P5-card, from the throwaway origin/main
// copy that setup-app-v2.sh serves on :3317 (/?mock=1, fixture world with brand renames, no real DB).
//
//   bash video/capture/setup-app-v2.sh && node video/capture/capture-v2.mjs [P1 P3 P5]
//
// Output: video/footage/v2/<ID>.mp4 (+ <ID>-full.mp4 masters where cut), stills/, manifest.json.
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import {
  BASE, FPS, DESKTOP, PHONE, launch, newPage, Recorder, sleep, cursorAt, moveTo, clickOn, centerOf, smoothScroll, hideCursor,
} from "./lib.mjs";

const OUT = path.resolve(new URL("../footage/v2", import.meta.url).pathname);
const STILLS = path.join(OUT, "stills");
const MANIFEST = path.join(OUT, "manifest.json");
const VOUCH_AUDIO = process.env.VOUCH_AUDIO ?? "/tmp/sl-vouch.webm";
mkdirSync(STILLS, { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { shots: {} };
const only = process.argv.slice(2);
const want = id => !only.length || only.includes(id);

const probe = file => {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file]).toString());
  return { width: j.streams[0].width, height: j.streams[0].height, duration: +(+j.format.duration).toFixed(2) };
};
const cut = (src, id, a, b) => {
  const file = path.join(OUT, `${id}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", a.toFixed(3), "-i", src, "-t", (b - a).toFixed(3),
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), file]);
  return file;
};
// Stills from the encoded file at given seconds.
const stills = (file, id, list) => list.map(([label, t]) => {
  const png = path.join(STILLS, `${id}_${label}.png`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", Math.max(0, t).toFixed(3), "-i", file, "-frames:v", "1", png]);
  return `footage/v2/stills/${path.basename(png)}`;
});
const rel = (marks, t0) => Object.fromEntries(Object.entries(marks).filter(([, v]) => v >= t0 - 0.01).map(([k, v]) => [k, +(v - t0).toFixed(2)]));
function record(id, file, marks, extra) {
  const p = probe(file);
  manifest.shots[id] = { file: `footage/v2/${path.basename(file)}`, ...p, fps: FPS, timestamps: marks, ...extra };
  manifest.generated = new Date().toISOString();
  manifest.note = "v2 proof inserts. StanLead UI from origin/main in a throwaway copy, /?mock=1 (ALLOW_MOCK=1, no keys, empty database): the recorded fixture streams, brand names renamed in the fixture copies (Glow Recipe → Dewline, Topicals → Fable Skin, Bubble Skincare → Lumen Skin, Dew Drops → Daily Dew Serum, stan.example → stan.store). All people are fictional. Label these 'example · mock data' in the edit. Timestamps are seconds from the start of each file. Desktop: 1536x864 CSS at DPR 2 → 2560x1440. Phone: 390x844 at DPR 3 → 1170x2532. Cursor/touch dot and click ripple are injected overlays.";
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  console.log(`${id}: ${p.duration}s ${p.width}x${p.height}`, marks);
}
async function waitFor(fn, ms = 60000, every = 100) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(every); }
  throw new Error("timed out: " + fn);
}
// Normalised rects (0..1 of the viewport) of the visible people names, for the editor.
async function nameRects(page, names) {
  return page.evaluate(names => {
    const W = innerWidth, H = innerHeight, out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      for (const name of names) {
        const i = n.data.indexOf(name); if (i < 0) continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + name.length);
        for (const b of r.getClientRects()) {
          if (b.width < 2 || b.bottom < 0 || b.top > H || b.right < 0 || b.left > W) continue;
          out.push({ name, x: +(b.left / W).toFixed(4), y: +(b.top / H).toFixed(4), w: +(b.width / W).toFixed(4), h: +(b.height / H).toFixed(4) });
        }
      }
    }
    return out;
  }, names);
}
const NAMES = ["Kay Brooks", "Maya Lee", "Jordan Park", "Lena Ortiz", "Dev Rao", "Priya Shah", "Sam Okafor"];

const browser = await launch(2);

if (want("P1") || want("P3")) {
  const page = await newPage(browser, DESKTOP);
  await page.goto(`${BASE}/?mock=1`);
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
  await page.reload();
  const find = page.getByRole("button", { name: "Find who can say yes" });
  await find.waitFor();
  await sleep(1200);
  await page.fill("textarea[name=goal]", "Get a skincare brand deal");
  await page.fill("input[name=name]", "Kay Brooks");
  await page.fill("input[name=about]", "Beauty creator, 40k on YouTube");
  await sleep(600);
  await cursorAt(page, 1100, 700);

  // ---- P1: orbit filling with the honesty counter.
  const r = new Recorder(page, "P1");
  await r.start();
  await sleep(600);
  r.marks["click-find"] = await clickOn(page, find, r, { pause: 600 });
  await moveTo(page, 1400, 800, 800);
  await waitFor(async () => (await page.locator("[role=tab][data-target]").count()) >= 1, 60000, 50);
  r.mark("targets-visible");
  await waitFor(async () => (await page.locator("[data-person]").count()) >= 1, 60000, 50);
  r.mark("first-orbit-chip");
  await waitFor(() => page.getByText("Glow = you may know them").isVisible().catch(() => false), 90000, 50).catch(() => {});
  r.mark("glow-legend");
  await waitFor(() => page.getByRole("button", { name: "Show me how to earn a link" }).isVisible().catch(() => false), 120000, 50);
  r.mark("research-done");
  await sleep(1800);
  const rectsP1 = await nameRects(page, NAMES);
  const counter = (await page.locator("aside").first().innerText()).match(/\d+ pages read, \d+ links verified, \d+ rejected/)?.[0];
  await r.stop();
  const full = path.join(OUT, "P1-orbit-full.mp4");
  r.encode({ out: full });
  rmSync(r.dir, { recursive: true, force: true });
  const m = r.marks, b = m["research-done"] + 1.6, a = Math.max(m["first-orbit-chip"] - 0.6, b - 8.5);
  const f1 = cut(full, "P1-orbit", a, b);
  const p1 = probe(f1);
  record("P1-orbit", f1, rel(m, a), {
    master: { file: "footage/v2/P1-orbit-full.mp4", timestamps: rel(m, 0), duration: probe(full).duration },
    stills: stills(f1, "P1", [["filling", (p1.duration) * 0.45], ["full", p1.duration - 0.3]]),
    finalCounter: counter, nameRectsAtEnd: rectsP1,
    source: "mock (?mock=1), fixture world renamed", speed: "the app's own mock pace (fixture timeline at 0.35x its recorded gaps)",
    description: `Orbit around Maya Lee (Dewline) filling chip by chip while the honesty counter ticks up to '${counter}'; Jordan Park's chip glows; the button turns to 'Show me how to earn a link'. Cut is the last ~8.5 s; P1-orbit-full.mp4 has the whole take from the Find click.`,
  });

  if (want("P3")) {
    // Setup taps the mock phase 2 was recorded with (off camera): Sam Okafor (Know a bit) on Dev's tab,
    // Priya Shah (Know well) on Maya's. Jordan's tap is on camera.
    await hideCursor(page);
    const quickTap = async (loc, key) => {
      await loc.click(); await page.getByRole("dialog").waitFor(); await sleep(300);
      await page.keyboard.press(key); await sleep(300); await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" }); await sleep(300);
    };
    await page.locator('[role=tab][data-target="dev-rao@fable-skin"]').click();
    await page.locator('[data-person="sam-okafor@x"]').waitFor();
    await sleep(800);
    await quickTap(page.locator('[data-person="sam-okafor@x"]'), "2");
    await page.locator('[role=tab][data-target="maya-lee@dewline"]').click();
    await page.locator('[data-person="priya-shah@dewline"]').waitFor();
    await sleep(800);
    await quickTap(page.locator('[data-person="priya-shah@dewline"]'), "1");
    await sleep(1500);
    await cursorAt(page, 1250, 760);
    await hideCursor(page, false);
    const jordan = page.locator('[data-person="jordan-park@x"]');
    const r3 = new Recorder(page, "P3");
    await r3.start();
    await sleep(700);
    r3.marks["tap-jordan"] = await clickOn(page, jordan, r3, { pause: 500, ms: 700 });
    await page.getByRole("dialog").waitFor();
    await sleep(500);
    r3.marks["know-well"] = await clickOn(page, page.getByRole("dialog").getByRole("button", { name: /Know well/ }), r3, { pause: 400, ms: 500 });
    await sleep(500);
    r3.marks["done"] = await clickOn(page, page.getByRole("dialog").getByRole("button", { name: "Done" }), r3, { pause: 300, ms: 450 });
    await sleep(400);
    r3.marks["find-my-path"] = await clickOn(page, page.locator("aside button[data-find]"), r3, { pause: 450, ms: 600 });
    await moveTo(page, 1350, 380, 600);
    await waitFor(() => page.getByText(/Your best \d+ paths?|Your best path/).isVisible().catch(() => false), 60000, 50);
    r3.mark("results-visible");
    await sleep(1200);
    const rectsP3 = await nameRects(page, NAMES);
    await sleep(2200);
    r3.mark("end");
    await r3.stop();
    const f3 = path.join(OUT, "P3-results.mp4");
    r3.encode({ out: f3 });
    rmSync(r3.dir, { recursive: true, force: true });
    const m3 = rel(r3.marks, 0);
    const path1 = await page.locator("ol > li").first().innerText().catch(() => "");
    record("P3-results", f3, m3, {
      stills: stills(f3, "P3", [["know-popover", m3["know-well"] + 0.3], ["results", m3["results-visible"] + 1.2], ["results-hold", m3["end"] - 0.2]]),
      nameRectsAtResults: rectsP3,
      path1: path1.replace(/\n+/g, " / ").slice(0, 400),
      source: "mock (?mock=1), fixture world renamed", speed: "real time (mock phase 2 at the app's mock pace)",
      description: "Tap Jordan Park's glowing chip in Maya's orbit → popover → Know well → Done → Find my path (3 tapped: Sam Okafor and Priya Shah were tapped off camera so mock phase 2 matches its recording) → results: Path 1 You → Jordan Park → Maya Lee with the receipt chip on the Jordan → Maya hop (creatorweek.example). Receipt tooltips not hovered (hovering a path card opens all of them at once).",
    });
  }
  await page.context().close();
}

if (want("P5")) {
  const page = await newPage(await launch(3, ["--autoplay-policy=no-user-gesture-required"]), PHONE);
  // The mock card has no recording; serve a placeholder (macOS 'say' TTS, labelled example) for the player.
  await page.route(/\/api\/cards\/demo\/audio/, r => r.fulfill({ status: 200, contentType: "audio/webm", body: readFileSync(VOUCH_AUDIO) }));
  await page.goto(`${BASE}/c/demo`);
  await page.getByText(/would like to talk with you/).waitFor();
  await sleep(1500);
  await cursorAt(page, 300, 700);
  await hideCursor(page);
  const r = new Recorder(page, "P5");
  await r.start();
  await sleep(1200);
  r.mark("top-ladder-vouched");
  const rectsTop = await nameRects(page, NAMES);
  const voice = page.getByText(/'s voice$/).first();
  const vb = await voice.boundingBox().catch(() => null);
  r.mark("scroll");
  await smoothScroll(page, vb ? Math.max(0, vb.y - 220) : 420, 1600);
  await sleep(500);
  r.mark("voice-visible");
  const play = page.getByRole("button", { name: /play/i }).first();
  await hideCursor(page, false);
  if (await play.count()) { r.marks["tap-play"] = await clickOn(page, play, r, { pause: 600 }); }
  await moveTo(page, 330, 760, 500);
  await sleep(3200);
  const rectsVoice = await nameRects(page, NAMES);
  r.mark("end");
  await r.stop();
  const f5 = path.join(OUT, "P5-card.mp4");
  r.encode({ out: f5 });
  rmSync(r.dir, { recursive: true, force: true });
  const m5 = rel(r.marks, 0);
  record("P5-card", f5, m5, {
    stills: stills(f5, "P5", [["top-vouched", 0.9], ["voice-player", m5["voice-visible"] + 0.2], ["playing", m5["end"] - 0.2]]),
    nameRectsTop: rectsTop, nameRectsVoice: rectsVoice,
    source: "mock Path Card (/c/demo, ALLOW_MOCK=1; fixture eval/fixtures/demo-card.json renamed, hasAudio set true in the copy)",
    speed: "real time",
    description: "Phone, target view of the mock Path Card: ladder Found → Confirmed → Vouched, 'Kay Brooks would like to talk with you', How you're connected, then a slow scroll to Jordan's voice: the voice-note player, tap play (the progress runs), 'Jordan Park vouched for Kay…'. The audio served to the player is a placeholder (macOS TTS); the clip itself is silent: lay the film's example voice over it.",
  });
  await page.context().browser().close();
}

await browser.close();
console.log("done →", MANIFEST);
