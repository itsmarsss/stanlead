// Measures the deck's real frame rate on a slide under a given renderer, to pick a QA setup
// whose motion matches a real laptop.   node scripts/fps.mjs 3/2 [gpu|soft]
import { chromium } from "playwright-core";

const [pos = "3/2", mode = "gpu"] = process.argv.slice(2);
const args = mode === "gpu"
  ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
  : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ channel: "chrome", headless: true, args });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`http://localhost:5174/#/${pos}`);
await page.waitForTimeout(3000);
const r = await page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / 2); };
  requestAnimationFrame(tick);
}));
const gl = await page.evaluate(() => {
  const c = document.createElement("canvas").getContext("webgl2");
  const d = c?.getExtension("WEBGL_debug_renderer_info");
  return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : "n/a";
});
console.log(`${mode}: ${r} fps · ${gl}`);
await browser.close();
