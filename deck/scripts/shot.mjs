// Screenshots deck states with headless Chromium, for checking a slide without a person.
//   node scripts/shot.mjs 3/0 3/2 4/1        → /tmp/deckshots/3-0.png …
//   node scripts/shot.mjs --walk 3           → presses → through every step of slide 3, a shot per step
// slide/step: slide is 1-based (as in the URL hash). Needs `pnpm dev` running (DECK_URL
// overrides http://localhost:5174). WAIT_MS (default 2500) is how long animations get to settle;
// REDUCED=1 emulates prefers-reduced-motion, so every build snaps to its final state.
// Uses Playwright's Chromium, or Chrome if CHROME is set to its executable. Prints console errors.
import { chromium } from "playwright-core";
import { mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";

const URL = process.env.DECK_URL ?? "http://localhost:5174/";
const OUT = process.env.OUT ?? "/tmp/deckshots";
const WAIT = +(process.env.WAIT_MS ?? 2500);
const shell = `${homedir()}/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.CHROME ?? (existsSync(shell) ? shell : chrome);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
page.on("console", m => { if (m.type() === "error" || m.type() === "warning") console.log(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", e => console.log(`[pageerror] ${e.message}`));

const args = process.argv.slice(2);
if (args[0] === "--walk") {
  const slide = args[1] ?? "1";
  await page.goto(`${URL}#/${slide}/0`);
  for (let step = 0; ; step++) {
    await page.waitForTimeout(WAIT);
    const file = `${OUT}/${slide}-${step}.png`;
    await page.screenshot({ path: file });
    console.log(file);
    const before = await page.evaluate(() => location.hash);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(50);
    const after = await page.evaluate(() => location.hash);
    // Stop when the slide changes, or when → did nothing (the last step of the last slide).
    if (after === before || after.slice(2).split("/")[0] !== slide || step > 20) break;
  }
} else {
  for (const arg of args) {
    const [slide, step = "0"] = arg.split("/");
    await page.goto("about:blank");
    await page.goto(`${URL}#/${slide}/${step}`);
    await page.waitForTimeout(WAIT);
    const file = `${OUT}/${slide}-${step}.png`;
    await page.screenshot({ path: file });
    console.log(file);
  }
}
await browser.close();
