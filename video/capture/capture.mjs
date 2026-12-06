// Records the Bridge UI shots for the launch video (video/script.md S01, S05, S07, S08, S10, S12,
// S13, S14) from the throwaway app copy that setup-app.sh builds and serves on :3317.
//
//   One command, from the repo root:   bash video/capture/capture-all.sh
//   Or, with the app copy already up:  node video/capture/capture.mjs [S05 S12 ...]
//
// Output: video/footage/<ID>.mp4 (H.264 yuv420p crf 16), video/footage/stills/*.png and
// video/footage/manifest.json (sizes, fps, duration, key-moment timestamps in seconds, honest notes).
//
// Two data sources, both fictional, both rendered by the real app with no API keys:
//   mock      /?mock=1: the recorded fixture streams (eval/fixtures/demo-phase*.jsonl), brands renamed.
//   synthetic the real pipeline run over the hand-written fake world (scripts/record-demo.ts), pinned
//             as "demo"; needed where mock mode has no data: the rejected list, Generic style,
//             a Path Card that hasn't been vouched yet, and Text Bridge (which replays it).
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import {
  BASE, OUT, FPS, DESKTOP, PHONE, launch, newPage, Recorder, sleep, cursorAt, moveTo, clickOn, centerOf,
  typeHuman, smoothScroll, hideCursor,
} from "./lib.mjs";

const APP = process.env.APP ?? "/tmp/bridge-video-app";
const RUN_ID = readFileSync(path.join(APP, "data/synthetic-run-id"), "utf8").trim();
const MANIFEST = path.join(OUT, "manifest.json");
mkdirSync(OUT, { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { shots: {} };

const only = process.argv.slice(2);
const want = id => !only.length || only.includes(id);

function probe(file) {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file]).toString());
  return { width: j.streams[0].width, height: j.streams[0].height, duration: +(+j.format.duration).toFixed(2) };
}

// Cut [a, b] (seconds) out of a master into its own file; marks are shifted to the cut.
function cut(src, id, a, b) {
  const file = path.join(OUT, `${id}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", a.toFixed(3), "-i", src, "-t", (b - a).toFixed(3),
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), file]);
  return file;
}

function record(id, file, marks, extra) {
  const p = probe(file);
  manifest.shots[id] = { file: `footage/${path.basename(file)}`, ...p, fps: FPS, timestamps: marks, ...extra };
  manifest.generated = new Date().toISOString();
  manifest.note = "Timestamps are seconds from the start of each file. Desktop: 1536x864 CSS viewport at deviceScaleFactor 2, encoded at 2560x1440 (16:9; push in up to ~133% on a 1920x1080 timeline without upscaling). Phone: 390x844 at DPR 3, 1170x2532. All data is fictional (video world: Dewline, Fable Skin, Lumen Skin). The cursor/touch dot and click ripple are injected overlays, not part of the app.";
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  console.log(`${id}: ${p.duration}s ${p.width}x${p.height}`, marks);
}

const rel = (marks, t0) => Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, +(v - t0).toFixed(2)]));

async function waitFor(fn, ms = 60000, every = 100) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(every); }
  throw new Error("timed out: " + fn);
}

const browser = await launch(2);
// Fake mic (a test tone) so the Path Card voice recorder works headless.
const phoneBrowser = await launch(3, ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);

// ---------------------------------------------------------------------------------------------
// Mock session: S05 (input → targets) + S07 (orbit filling), S08 (chip → quote), S10 (know-tap →
// Find my path), S12 (results). One continuous browser session, so the shots match.
if (["S05", "S07", "S08", "S10", "S12"].some(want)) {
  const page = await newPage(browser, DESKTOP);
  await page.goto(`${BASE}/?mock=1`);
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
  await page.reload();
  await page.getByRole("button", { name: "Find who can say yes" }).waitFor();
  await sleep(1500);
  await cursorAt(page, 1180, 700);

  // ---- S05 + S07: one take, cut in two.
  const r = new Recorder(page, "S05_S07");
  await r.start();
  await sleep(1000);
  r.still("S05_input-empty");
  await clickOn(page, page.locator("textarea[name=goal]"), r, { pause: 500, dx: -200 });
  r.mark("type-goal");
  await typeHuman(page, "Get a skincare brand deal", 15);
  await page.keyboard.press("Escape");   // dismiss the inline completion, if any
  await sleep(400);
  await clickOn(page, page.locator("input[name=name]"), r, { pause: 350, dx: -100 });
  await typeHuman(page, "Kay Brooks", 15);
  await sleep(300);
  await clickOn(page, page.locator("input[name=about]"), r, { pause: 350, dx: -100 });
  await typeHuman(page, "Beauty creator, 40k on YouTube", 20);
  await sleep(300);
  await clickOn(page, page.getByRole("button", { name: "Add your links (optional)" }), r, { pause: 500 });
  await page.locator("#profile-links").waitFor();
  await sleep(400);
  await clickOn(page, page.locator("#profile-links"), r, { pause: 400, dx: -150 });
  r.mark("paste-stan-link");
  await page.keyboard.insertText("https://stan.store/kaybeauty");   // a paste
  await sleep(1200);
  r.still("S05_form-filled");
  const tFind = await clickOn(page, page.getByRole("button", { name: "Find who can say yes" }), r, { pause: 900 });
  r.marks["click-find"] = tFind;
  await moveTo(page, 1330, 790, 900);   // park the cursor out of the way
  await waitFor(() => page.getByText("Reading about you").first().isVisible().catch(() => false), 10000, 50);
  r.mark("reading-your-page");
  await waitFor(() => page.getByText("Looking for").first().isVisible().catch(() => false), 30000, 50);
  r.mark("spec-line");
  await waitFor(async () => (await page.locator("[role=tab][data-target]").count()) >= 1, 30000, 50);
  r.mark("first-target");
  await waitFor(async () => (await page.locator("[role=tab][data-target]").count()) >= 3, 30000, 50);
  r.mark("targets-visible");
  await sleep(1200);
  r.still("S05_targets");
  await waitFor(async () => (await page.locator("[data-person]").count()) >= 1, 30000, 50);
  r.mark("first-orbit-chip");
  await sleep(3000);
  r.still("S07_filling");
  await waitFor(() => page.getByText("Glow = you may know them").isVisible().catch(() => false), 60000, 50);
  r.mark("glow-legend");
  await waitFor(() => page.getByRole("button", { name: "Show me how to earn a link" }).isVisible().catch(() => false), 90000, 50);
  r.mark("research-done");
  await sleep(1800);
  r.still("S07_orbit-full");
  await r.stop();
  const master = r.encode({ out: "/tmp/bridge-video-frames/S05_S07.mp4" });
  r.writeStills();
  const m = r.marks;
  if (want("S05")) {
    const a = 0, b = m["targets-visible"] + 1.6;
    record("S05", cut(master.file, "S05", a, b), rel({ start: 0, "click-goal": m["type-goal"], "paste-stan-link": m["paste-stan-link"], "click-find": m["click-find"], "reading-your-page": m["reading-your-page"], "spec-line": m["spec-line"], "first-target": m["first-target"], "targets-visible": m["targets-visible"] }, a), {
      source: "mock (?mock=1)", speed: "real time; typing is live",
      description: "Input screen with the Mock data badge: goal typed, name and one-line about typed, Stan Store link pasted (https://stan.store/kaybeauty; fixture copy edited from stan.example), Find who can say yes, progress line 'Reading about you…', the 'Looking for … at places like Dewline, Fable Skin, Lumen Skin' line, then three target tabs (Maya Lee · Dewline, Dev Rao · Fable Skin, Lena Ortiz · Lumen Skin).",
    });
  }
  if (want("S07")) {
    const a = Math.max(0, m["targets-visible"] - 0.8), b = m["research-done"] + 1.8;
    record("S07", cut(master.file, "S07", a, b), rel({ "targets-visible": m["targets-visible"], "first-orbit-chip": m["first-orbit-chip"], "glow-legend": m["glow-legend"], "research-done": m["research-done"] }, a), {
      source: "mock (?mock=1)",
      speed: "app's own mock pace: the fixture timeline played at 0.35x its recorded gaps (the app default for ?mock=1). It is a recorded synthetic stream, not a live run, so no 'N× speed' badge applies; label it mock data.",
      description: "Orbit around Maya Lee fills chip by chip while the honesty counter counts up to 41 pages read · 18 links verified · 7 rejected; Jordan Park's chip glows ('We think you know them'); research ends and the button becomes 'Show me how to earn a link'.",
    });
  }
  rmSync(r.dir, { recursive: true, force: true });

  const jordan = page.locator('[data-person="jordan-park@x"]');
  // ---- S08 (mock part): the source chip → the quote.
  if (want("S08") || want("S10") || want("S12")) {
    const r8 = new Recorder(page, "S08");
    await r8.start();
    await sleep(1000);
    r8.marks["click-chip"] = await clickOn(page, jordan, r8, { pause: 800 });
    await page.getByRole("dialog").waitFor();
    await sleep(900);
    const chip = page.getByRole("dialog").locator("[data-receipt]").filter({ hasText: "creatorweek.example" }).first();
    const c = await centerOf(page, chip, { dx: 120, dy: 8 });
    await moveTo(page, c.x, c.y, 900);
    r8.mark("hover-source-chip");
    await sleep(300);
    r8.mark("quote-visible");
    await sleep(2600);
    r8.still("quote");
    const chip2 = page.getByRole("dialog").locator("[data-receipt]").filter({ hasText: "dewline.example" }).first();
    if (await chip2.count()) {
      const c2 = await centerOf(page, chip2, { dx: 120, dy: 8 });
      await moveTo(page, c2.x, c2.y, 700);
      r8.mark("second-quote-visible");
      await sleep(2200);
      r8.still("quote2");
    }
    await moveTo(page, c.x + 40, c.y + 140, 500);
    await page.keyboard.press("Escape");
    r8.mark("popover-closed");
    await sleep(1000);
    await r8.stop();
    const o = r8.encode({ out: path.join(OUT, "S08.mp4") });
    r8.writeStills();
    if (want("S08")) record("S08", o.file, rel(r8.marks, 0), {
      source: "mock (?mock=1)", speed: "real time",
      description: "Part 1 of S08. Tap Jordan Park's chip → the know popover. Hover the green receipt 'creatorweek.example · collab': the tooltip shows the exact quote, “Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park”. Then the second receipt (dewline.example · sponsored: “Maya Lee brought Jordan Park on as one of the first creators for the Daily Dew Serum launch campaign”). The receipt links go to .example pages that don't exist, so the 'page opens at the highlighted sentence' beat isn't capturable: push in on the tooltip instead. Part 2 (the rejected list) is S08b.",
    });
    rmSync(r8.dir, { recursive: true, force: true });
  }

  // ---- S10: chip glow → popover → Know well → Find my path.  S12 (mock part) follows on.
  if (want("S10") || want("S12")) {
    await cursorAt(page, 1250, 760);
    const r10 = new Recorder(page, "S10");
    await r10.start();
    await sleep(1200);
    r10.mark("chip-glow");
    r10.still("glow");
    r10.marks["click-chip"] = await clickOn(page, jordan, r10, { pause: 900 });
    await page.getByRole("dialog").waitFor();
    await sleep(700);
    r10.marks["click-know-well"] = await clickOn(page, page.getByRole("dialog").getByRole("button", { name: /Know well/ }), r10, { pause: 800 });
    await sleep(900);
    r10.still("know-well");
    r10.marks["click-done"] = await clickOn(page, page.getByRole("dialog").getByRole("button", { name: "Done" }), r10, { pause: 600 });
    await sleep(900);
    r10.still("tapped");
    // The other two taps mock phase 2 was recorded with (its paths: "You → Priya: know well",
    // "You → Sam: know a bit"), quickly: chip → number key → Esc.
    const quickTap = async (loc, key, label) => {
      r10.marks[`click-${label}`] = await clickOn(page, loc, r10, { pause: 350, ms: 550 });
      await page.getByRole("dialog").waitFor();
      await sleep(450);
      await page.keyboard.press(key);
      await sleep(500);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await sleep(300);
    };
    await quickTap(page.locator('[data-person="priya-shah@dewline"]'), "1", "priya-know-well");
    r10.marks["click-dev-tab"] = await clickOn(page, page.locator('[role=tab][data-target="dev-rao@fable-skin"]'), r10, { pause: 350, ms: 600 });
    await page.locator('[data-person="sam-okafor@x"]').waitFor();
    await sleep(700);
    await quickTap(page.locator('[data-person="sam-okafor@x"]'), "2", "sam-know-a-bit");
    await page.locator("aside button[data-find]", { hasText: "3 tapped" }).waitFor();
    await sleep(500);
    r10.still("three-tapped");
    const find = page.locator("aside button[data-find]");
    r10.marks["click-find-path"] = await clickOn(page, find, r10, { pause: 1000 });
    await moveTo(page, 1300, 300, 700);
    await sleep(1400);
    await r10.stop();
    const o = r10.encode({ out: path.join(OUT, "S10.mp4") });
    r10.writeStills();
    if (want("S10")) record("S10", o.file, rel(r10.marks, 0), {
      source: "mock (?mock=1)", speed: "real time",
      description: "Jordan Park's chip glowing in the orbit → tap → popover ('We think you know Jordan.' with its receipt) → Know well (fills in, dots) → Done; the chip turns solid pink with a check, 'You know 1 · Jordan Park · Know well'. Then, quickly, the other two taps the mock phase 2 was recorded with, so S12 matches: Priya Shah (Maya's orbit) Know well, then the Dev Rao tab → Sam Okafor Know a bit (number keys 1/2 in the popover, Esc to close). Button 'Find my path · 3 tapped' → tap → 'Finding your path…' with skeletons. No voice note recorded (the mic needs a real device).",
    });
    rmSync(r10.dir, { recursive: true, force: true });

    // ---- S12a: results (mock).
    const r12 = new Recorder(page, "S12");
    await r12.start();
    await waitFor(() => page.getByText(/Your best \d+ paths?|Your best path/).isVisible().catch(() => false), 60000, 50);
    r12.mark("results-visible");
    await sleep(2200);
    r12.still("results");
    const p1 = page.locator("ol > li").first();
    // No receipt hover here: PathItem's card is a Tailwind `group`, so hovering anywhere on a path
    // card shows every receipt tooltip in it at once (two overlapping). The quote beat is S08.
    await sleep(1600);
    r12.still("receipts");
    const panel = page.locator("#messages");
    const talk = panel.getByRole("tab", { name: "Things to talk about" });
    r12.marks["click-things-to-talk-about"] = await clickOn(page, talk, r12, { pause: 600 });
    await moveTo(page, page.__cur.x + 30, page.__cur.y + 90, 400);
    await sleep(2600);
    r12.still("things-to-talk-about");
    r12.marks["click-ask-jordan"] = await clickOn(page, panel.getByRole("tab", { name: /^Ask / }), r12, { pause: 600 });
    await moveTo(page, page.__cur.x + 30, page.__cur.y + 90, 400);
    await sleep(2600);
    r12.still("ask-jordan");
    r12.marks["click-opener"] = await clickOn(page, panel.getByRole("tab", { name: /^Opener/ }), r12, { pause: 600 });
    await moveTo(page, page.__cur.x + 30, page.__cur.y + 90, 400);
    await sleep(3000);
    r12.still("opener");
    await r12.stop();
    const o12 = r12.encode({ out: path.join(OUT, "S12.mp4") });
    r12.writeStills();
    if (want("S12")) record("S12", o12.file, rel(r12.marks, 0), {
      source: "mock (?mock=1)", speed: "real time (mock phase 2 at the app's 0.35x mock pace)",
      description: "Results: 'Your best 3 paths'. Path 1 You → Jordan Park → Maya Lee with a receipt on each hop (not hovered: hovering a path card opens all its receipt tooltips at once, a UI bug; the quote beat is S08). Messages panel: Things to talk about (with Maya: 'Her Creator Week 2025 panel on brand-creator trust' and 'The Daily Dew Serum creator launch she ran', each with its source chip), Ask Jordan, Opener for Maya. The Your voice / Generic toggle is visible but not flipped here: mock mode can't regenerate, so the flip is S12b (synthetic run).",
    });
    rmSync(r12.dir, { recursive: true, force: true });
  }
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------
// Synthetic replay: S08b / S01 (the rejected list; mock mode has no list, only the count).
async function syntheticOrbit() {
  const page = await newPage(browser, DESKTOP);
  await page.goto(`${BASE}/?demo=demo`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload();
  await waitFor(async () => (await page.locator("textarea[name=goal]").inputValue()).length > 5, 15000);
  await page.getByRole("button", { name: "Find who can say yes" }).click();
  await waitFor(() => page.getByRole("button", { name: "Show me how to earn a link" }).isVisible().catch(() => false), 120000, 200);
  await sleep(2500);
  return page;
}

if (want("S08b") || want("S08c") || want("S01")) {
  const page = await syntheticOrbit();
  const rejectedBtn = page.locator("aside").getByRole("button", { name: /rejected/ });
  if (want("S08b")) {
    await cursorAt(page, 1200, 400);
    const r = new Recorder(page, "S08b");
    await r.start();
    await sleep(1000);
    r.marks["click-rejected"] = await clickOn(page, rejectedBtn, r, { pause: 900 });
    await page.getByText("Links no page backed up. Thrown out.").waitFor();
    r.mark("list-open");
    await sleep(800);
    const item = page.locator("aside li").first();
    const c = await centerOf(page, item);
    const ib = await item.boundingBox();
    await moveTo(page, c.x + 90, ib.y + ib.height + 40, 900);
    r.mark("hover-rejected-item");
    await sleep(2800);
    r.still("rejected-list");
    await r.stop();
    const o = r.encode({ out: path.join(OUT, "S08b.mp4") });
    r.writeStills();
    record("S08b", o.file, rel(r.marks, 0), {
      source: "synthetic run (real pipeline over the fake world, replayed via /?demo=demo)", speed: "real time",
      description: "Part 2 of S08: orbit around Maya Lee (synthetic world, 2 targets) → tap '1 rejected' under the honesty counter → 'Links no page backed up. Thrown out.' with one entry: Maya Lee – Lena Ortiz · quote not on the page, “Lena Ortiz co-hosted the trust panel wit…”, creatorweek.example. Only one rejected link exists in this world; no Mock data badge (not ?mock=1) — add the badge in the edit.",
    });
    rmSync(r.dir, { recursive: true, force: true });
  }
  if (want("S08c")) {
    // The rejected list panel alone, cropped at element level from a 2x take: no counters, goal or
    // tabs in frame (the synthetic counters differ from the mock shots). No cursor.
    await page.reload();
    await waitFor(() => page.getByRole("button", { name: "Show me how to earn a link" }).isVisible().catch(() => false), 120000, 200);
    await sleep(2000);
    await hideCursor(page);
    const r = new Recorder(page, "S08c");
    await r.start();
    await sleep(800);
    await rejectedBtn.click();
    const panelText = page.getByText("Links no page backed up. Thrown out.");
    await panelText.waitFor();
    r.mark("list-open");
    await sleep(600);   // the panel's rise animation
    const box = await panelText.locator("xpath=..").boundingBox();
    r.still("full");
    await sleep(3400);
    await r.stop();
    const master = r.encode({ out: "/tmp/bridge-video-frames/S08c_full.mp4" });
    const pad = 10, k = DESKTOP.out.width / DESKTOP.viewport.width;   // CSS px → encoded px
    const even = v => Math.round(v / 2) * 2;
    const cw = even((box.width + pad * 2) * k), ch = even((box.height + pad * 2) * k);
    const cx = even((box.x - pad) * k), cy = even((box.y - pad) * k);
    const file = path.join(OUT, "S08c.mp4");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", master.file, "-vf", `crop=${cw}:${ch}:${cx}:${cy}`,
      "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), file]);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-sseof", "-0.5", "-i", file, "-frames:v", "1", path.join(OUT, "stills", "S08c_rejected-panel.png")]);
    record("S08c", file, rel(r.marks, 0), {
      source: "synthetic run (as S08b)", speed: "real time",
      crop: { cssBox: { x: Math.round(box.x - pad), y: Math.round(box.y - pad), w: Math.round(box.width + pad * 2), h: Math.round(box.height + pad * 2) }, fromFrame: `${DESKTOP.out.width}x${DESKTOP.out.height}` },
      description: "Tight crop of just the rejected-links panel (no honesty counters, goal bar or tabs): it rises in at list-open, then holds. 'Links no page backed up. Thrown out.' / Maya Lee – Lena Ortiz · quote not on the page / “Lena Ortiz co-hosted the trust panel wit…” (truncated by the UI) / creatorweek.example. The one real reject in the synthetic world; nothing added. No cursor. Small native size: scale it up in the edit (it was captured at 2x).",
    });
    rmSync(r.dir, { recursive: true, force: true });
  }
  if (want("S01")) {
    await page.reload();
    await waitFor(() => rejectedBtn.isVisible().catch(() => false), 60000, 200);
    await waitFor(() => page.getByRole("button", { name: "Show me how to earn a link" }).isVisible().catch(() => false), 120000, 200);
    await sleep(2000);
    await hideCursor(page);
    await rejectedBtn.click();
    await page.getByText("Links no page backed up. Thrown out.").waitFor();
    await sleep(1500);
    const r = new Recorder(page, "S01");
    await r.start();
    r.still("rejected");
    await sleep(500);
    // A slow push across the panel, so the editor has motion to blur under the hook card.
    await smoothScroll(page, 160, 5000);
    await sleep(800);
    await r.stop();
    const o = r.encode({ out: path.join(OUT, "S01.mp4") });
    r.writeStills();
    record("S01", o.file, { start: 0, "list-visible": 0 }, {
      source: "synthetic run (see S08b)", speed: "real time",
      description: "No cursor. The orbit with the rejected list already open in the side panel (1 entry: Maya Lee – Lena Ortiz · quote not on the page), the page drifting down slowly over 5 s. The list is one item long, so there is nothing to 'scroll' through: for the hook, blur it and let the card carry the line, or use S08b's frames.",
    });
    rmSync(r.dir, { recursive: true, force: true });
  }
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------
// S12b: the Your voice / Generic flip on the synthetic run (Generic stored by record-synthetic.ts).
if (want("S12b")) {
  const page = await newPage(browser, DESKTOP);
  await page.goto(`${BASE}/?run=${RUN_ID}`);
  const panel = page.locator("#messages");
  await panel.waitFor();
  await panel.getByRole("tab", { name: /^Ask / }).click();
  await sleep(2000);
  await cursorAt(page, 1250, 700);
  const r = new Recorder(page, "S12b");
  await r.start();
  await sleep(1000);
  r.still("your-voice");
  r.marks["click-generic"] = await clickOn(page, panel.getByRole("button", { name: "Generic" }), r, { pause: 900 });
  await moveTo(page, page.__cur.x + 20, page.__cur.y + 80, 400);
  await sleep(2800);
  r.still("generic");
  r.marks["click-your-voice"] = await clickOn(page, panel.getByRole("button", { name: "Your voice" }), r, { pause: 700 });
  await moveTo(page, page.__cur.x + 20, page.__cur.y + 80, 400);
  await sleep(2800);
  r.marks["click-opener"] = await clickOn(page, panel.getByRole("tab", { name: /^Opener/ }), r, { pause: 600 });
  await moveTo(page, page.__cur.x + 20, page.__cur.y + 80, 400);
  await sleep(2400);
  r.still("opener-your-voice");
  r.marks["click-generic-2"] = await clickOn(page, panel.getByRole("button", { name: "Generic" }), r, { pause: 600 });
  await moveTo(page, page.__cur.x + 20, page.__cur.y + 80, 400);
  await sleep(2600);
  r.still("opener-generic");
  await r.stop();
  const o = r.encode({ out: path.join(OUT, "S12b.mp4") });
  r.writeStills();
  record("S12b", o.file, rel(r.marks, 0), {
    source: "synthetic run (/?run=<id>, hydrated; Generic written offline by the same writeMessages() against the fake model)", speed: "real time",
    description: "Results for the synthetic run, Ask Jordan tab: flip Your voice → Generic → Your voice, then the Opener for Maya in both styles. Your voice: 'Jordan, saw this: … Could you intro me to Maya? … I can shout out your channel in return.' Generic: 'Hi Jordan, you were part of this: … Would you be willing to introduce me to Maya? … Thanks, Kay'. The wording comes from the test world's canned model replies, so it reads a bit stiff; the difference is real but this is not a live model. Goal in the top bar is lowercase ('get a skincare brand deal') because that's the synthetic run's goal.",
  });
  rmSync(r.dir, { recursive: true, force: true });
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------
// S13: Path Card on a phone (synthetic card: not yet vouched, books on stan.store).
if (want("S13")) {
  // A fresh, un-vouched card each take: drop any card/vouch an earlier take left in the copy's DB.
  const Database = createRequire(path.join(APP, "package.json"))("better-sqlite3");
  const cdb = new Database(path.join(APP, "data/bridge.db"));
  cdb.exec("DELETE FROM vouches; DELETE FROM cards;");
  cdb.close();
  const res = await fetch(`${BASE}/api/cards`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId: RUN_ID, pathId: "p_jordan-park_maya-lee" }) });
  const card = await res.json();
  if (!card.bridgeUrl) throw new Error("card: " + JSON.stringify(card));
  const page = await newPage(phoneBrowser, PHONE);
  await page.context().grantPermissions(["microphone"], { origin: BASE });
  await page.route(/stan\.store/, r => r.fulfill({ status: 204, body: "" }));
  page.context().on("page", p => p.close().catch(() => {}));
  const local = u => u.replace(/^https?:\/\/[^/]+/, BASE);   // links use PUBLIC_BASE_URL (bridge.demo)
  await page.goto(local(card.bridgeUrl));
  await page.getByText("Your answer").waitFor();
  await sleep(1500);
  await cursorAt(page, 300, 700);
  await hideCursor(page);
  const r = new Recorder(page, "S13a");
  await r.start();
  await sleep(1200);
  r.still("bridge-top");
  r.mark("scroll");
  await smoothScroll(page, 560, 1800);
  await sleep(600);
  await smoothScroll(page, 900, 1600);
  await sleep(700);
  await hideCursor(page, false);
  r.marks["tap-intro"] = await clickOn(page, page.getByRole("radio", { name: /Intro/ }), r, { pause: 700 });
  await sleep(900);
  const recBtn = page.getByRole("button", { name: "Start recording a voice note" });
  if (await recBtn.count()) {
    await smoothScroll(page, 400, 900);
    await sleep(400);
    r.marks["tap-record"] = await clickOn(page, recBtn, r, { pause: 600 });
    await moveTo(page, 330, page.__cur.y - 150, 500);
    await sleep(4200);
    r.still("recording");
    const stop = page.getByRole("button", { name: /Stop recording/ });
    if (await stop.count()) r.marks["tap-stop"] = await clickOn(page, stop, r, { pause: 300 });
    await sleep(1200);
  }
  const send = page.getByRole("button", { name: /^Send / });
  r.marks["tap-send"] = await clickOn(page, send, r, { pause: 700 });
  await page.getByText(/Thanks! Now send/).waitFor({ timeout: 15000 });
  await sleep(300);
  { const tb = await page.getByText(/Thanks! Now send/).boundingBox(); await smoothScroll(page, tb.y - 260, 700); await moveTo(page, 360, 790, 500); }
  r.mark("vouch-sent");
  await sleep(2200);
  r.still("vouched");
  await r.stop();
  const oa = r.encode({ out: path.join(OUT, "S13a.mp4") });
  r.writeStills();
  record("S13a", oa.file, rel(r.marks, 0), {
    source: "synthetic Path Card (created by POST /api/cards on the synthetic run)", speed: "real time",
    description: "Phone, bridge view (Jordan's link): 'Kay Brooks is asking you for an intro to Maya Lee (Dewline).', Kay's ask, How you're connected with a receipt on each hop, Your answer → tap Intro → tap the mic, ~4 s recording with the countdown ring, stop → 'Send Intro + voice note' → 'Thanks! Now send Maya this link:'. The voice note is Chromium's fake microphone (a test tone), not a real person's voice.",
    bridgeUrl: card.bridgeUrl, targetUrl: card.targetUrl,
  });
  rmSync(r.dir, { recursive: true, force: true });

  // Target view.
  await page.goto(local(card.targetUrl));
  await page.getByText(/would like to talk with you/).waitFor();
  await sleep(1500);
  await hideCursor(page);
  const r2 = new Recorder(page, "S13b");
  await r2.start();
  await sleep(1200);
  r2.still("target-top");
  r2.mark("scroll");
  await smoothScroll(page, 500, 1800);
  await sleep(1400);
  r2.still("target-vouch");
  await hideCursor(page, false);
  const book = page.getByRole("link", { name: /Book a call with/ });
  await centerOf(page, book);
  r2.marks["tap-book-a-call"] = await clickOn(page, book, r2, { pause: 900 });
  await sleep(1500);
  r2.mark("booked");
  r2.still("booked");
  await sleep(1200);
  await r2.stop();
  const ob = r2.encode({ out: path.join(OUT, "S13b.mp4") });
  r2.writeStills();
  const bookingUrl = await page.getByRole("link", { name: /Book|Booked/ }).first().getAttribute("href").catch(() => null);
  record("S13b", ob.file, rel(r2.marks, 0), {
    source: "synthetic Path Card, target view", speed: "real time",
    description: "Phone, target view (Maya's link): progress Found → Confirmed → Vouched, 'Kay Brooks would like to talk with you', Jordan's vouch line with the voice-note player, How you're connected with receipts, then tap 'Book a call with Kay' (the booking page itself is not opened in the capture; the button flips to its booked state).",
    bookingUrl,
  });
  rmSync(r2.dir, { recursive: true, force: true });
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------
// S14: Text Bridge on /dev/phone (sim transport), replaying the synthetic run.
if (want("S14")) {
  const page = await newPage(phoneBrowser, PHONE);
  await page.goto(`${BASE}/dev/phone`);
  await page.locator('input[aria-label="From handle"]').fill(`+1555${Date.now() % 10000000}`);
  // Full-bleed for the editor's phone frame: drop the page's own phone-shaped card chrome and the
  // dev-only "from" field. App markup and behaviour are unchanged.
  await page.addStyleTag({ content: `
    main { padding: 0 !important; background: #fff !important; min-height: 100dvh !important; }
    main > div { max-width: none !important; height: 100dvh !important; max-height: none !important; border-radius: 0 !important; box-shadow: none !important; border: 0 !important; }
    main header { padding-top: 58px !important; }
    main header label { display: none !important; }
    main header > div { font-size: 17px !important; }
    main form { padding-bottom: 30px !important; }
  ` });
  await sleep(1500);
  const input = page.locator('input[aria-label="Message"]');
  const texts = () => page.$$eval("main .whitespace-pre-wrap", els => els.map(e => e.textContent));
  const has = async re => (await texts()).some(x => re.test(x));
  await cursorAt(page, 200, 790);
  await hideCursor(page);
  const r = new Recorder(page, "S14");
  await r.start();
  await sleep(1000);
  const say = async (t, label) => {
    await hideCursor(page, false);
    await clickOn(page, input, r, { pause: 300, dx: -60 });
    await typeHuman(page, t, 22);
    await sleep(300);
    const tt = await clickOn(page, page.getByRole("button", { name: "Send" }), r, { pause: 300 });
    r.marks[label] = tt;
    await hideCursor(page);
  };
  await say("get a skincare brand deal", "text-goal");
  await waitFor(() => has(/Stan Store or link-in-bio/), 20000);
  r.mark("asks-profile");
  await sleep(800);
  await say("Kay Brooks, beauty creator, 40k on YouTube https://stan.store/kaybeauty", "text-profile");
  await waitFor(() => has(/already know/), 20000);
  r.mark("asks-knows");
  await sleep(700);
  await say("skip", "text-skip");
  await waitFor(() => has(/People around them/), 90000);
  r.mark("list-arrived");
  await sleep(1500);
  r.still("list");
  await waitFor(() => has(/Prefer tapping/), 30000);
  await sleep(1500);
  await say("1 know well, 3 know well, 4", "text-numbers");
  await waitFor(() => has(/You → /), 90000);
  r.mark("path-arrived");
  await waitFor(() => has(/\/c\//), 90000);
  r.mark("path-card-link");
  // Hold until every reply has landed: the last text is in, no typing dots, the thread has
  // finished its smooth scroll to the bottom. Then 1.5 s.
  await waitFor(() => has(/next goal/), 30000);
  await waitFor(async () => (await page.locator('[aria-label="Bridge is typing"]').count()) === 0, 30000);
  await waitFor(() => page.evaluate(() => { const c = document.querySelector("main .overflow-y-auto"); return !c || c.scrollHeight - c.scrollTop - c.clientHeight < 2; }), 10000);
  await sleep(300);
  r.mark("thread-complete");
  r.still("path-card-link");
  await sleep(1500);
  r.still("done");
  // Where the stiff test-world line "Your launched a creator fund…" is on screen (CSS px, phone).
  const launched = await page.evaluate(() => {
    const el = [...document.querySelectorAll("main .whitespace-pre-wrap")].find(e => /Your launched/.test(e.textContent));
    if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), viewport: innerHeight };
  });
  await r.stop();
  const o = r.encode({ out: path.join(OUT, "S14.mp4") });
  r.writeStills();
  const all = await texts();
  const m = rel(r.marks, 0);
  record("S14", o.file, m, {
    source: "Text Bridge sim (/dev/phone, ALLOW_MOCK=1 MESSAGING=sim), replaying the cached synthetic run (same profile + goal key, same taps)", speed: "real time, unsped (the editor may speed it up with a badge)",
    elapsedFirstTextToCardLink: +(m["path-card-link"] - m["text-goal"]).toFixed(1),
    yourLaunchedLine: `The awkward test-world line "3. Your launched a creator fund for mid-size skincare creators" is in the "Things to talk about with Maya" bubble, which arrives at path-arrived (${m["path-arrived"]} s). 0 → ${m["path-arrived"]} s never shows it. After that it stays on screen (final layout: bubble at y ${launched?.top}–${launched?.bottom} of ${launched?.viewport} CSS px, upper part of the thread), so after ${m["path-arrived"]} s either cut away, crop/mask that bubble, or push in on the lower bubbles (the ask + Path Card link).`,
    description: `Full-bleed iMessage-style thread (page chrome and the dev 'from' field hidden with capture CSS). You text the goal, Bridge asks for a Stan Store or link-in-bio, you send name + one line + https://stan.store/kaybeauty, skip the 'anyone you know' question, Bridge texts back the best person (Maya Lee) and a numbered list of people around her, you reply '1 know well, 3 know well, 4', Bridge texts the path You → Jordan Park → Maya Lee, things to talk about, the ask to forward, and a Path Card link (https://bridge.demo/c/…, the PUBLIC_BASE_URL set in the throwaway copy: not a real host). This is a cached replay, not a live run, so it is faster than the 43 s live/warm-cache figure in the script: use this file's measured time and label it sim.`,
    thread: all,
  });
  rmSync(r.dir, { recursive: true, force: true });
  await page.context().close();
}

await browser.close();
await phoneBrowser.close();
console.log("done →", MANIFEST);
