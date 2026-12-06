#!/usr/bin/env node
// Headless smoke for the StanLead chat side panel (D55), over raw CDP (Node 22's WebSocket; no deps).
// Not a vitest file. Never opens linkedin.com.
//
//   corepack pnpm ext:build
//   node extension/test/smoke-chat.mjs --out /tmp/shots [--base http://localhost:3271] [--mock]
//        [--ask "Find casting producers at MrBeast"] [--ask "…"] [--onboarding] [--linkedin]
//        [--token <session token>] [--name "Sam Lee"] [--timeout 300]
//
// What it does: copies extension/dist to a temp dir with the optional permissions moved into the
// required lists (a native permission dialog can't be clicked headless, so the test copy is
// "pre-granted"; the real request list is checked by extension/src/settings.test.ts), launches
// Chrome for Testing headless with that copy, opens chrome-extension://<id>/sidepanel.html at
// 400×800, and:
//   --onboarding  screenshots the three setup screens (light + dark), with setup not done
//   (always)      seeds chrome.storage.local settings (setupDone, base, token, masked phone, name,
//                 linkedin) and
//                 screenshots the empty chat (light + dark)
//   --ask "…"     types and sends each message; screenshots the working state (first progress row)
//                 and the result when the turn is done, light + dark; prints the transcript
//   --mock        answers /api/* in the page with a canned conversation (no server needed)
//   (live)        the first /api/chat/hello of the run is answered quiet, so the empty state shows;
//                 the next load greets for real (screenshot NN-hello)
// Output: PNGs in --out (NN-name-light.png / -dark.png) and transcript.json / transcript.txt.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir, homedir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "../dist");

// ---- args ----
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const all = k => argv.flatMap((a, i) => (a === `--${k}` ? [argv[i + 1]] : []));
const flag = k => argv.includes(`--${k}`);
const OUT = resolve(opt("out", join(tmpdir(), "stanlead-shots")));
const BASE = opt("base", "http://localhost:3271");
const TOKEN = opt("token", "smoke-token");
const ACCOUNT = "smoke-account";
const NAME = opt("name", "Sam Lee");
const TIMEOUT = Number(opt("timeout", "300")) * 1000;
mkdirSync(OUT, { recursive: true });

export function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const pw = join(homedir(), "Library/Caches/ms-playwright");
  if (existsSync(pw)) {
    const dirs = readdirSync(pw).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const d of dirs) {
      for (const p of [`${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`, `${d}/chrome-mac/Chromium.app/Contents/MacOS/Chromium`, `${d}/chrome-linux/chrome`]) {
        if (existsSync(join(pw, p))) return join(pw, p);
      }
    }
  }
  // Branded Chrome ignores --load-extension since 137; only a last resort.
  return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
}

/** The test copy: optional permissions made required, so tools can open tabs without a dialog. */
function testCopy() {
  if (!existsSync(join(dist, "manifest.json"))) throw new Error("Run `corepack pnpm ext:build` first");
  const dir = mkdtempSync(join(tmpdir(), "stanlead-ext-"));
  cpSync(dist, dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  m.permissions = [...new Set([...m.permissions, ...(m.optional_permissions ?? [])])];
  m.host_permissions = [...new Set([...m.host_permissions, ...(m.optional_host_permissions ?? [])])];
  delete m.optional_permissions; delete m.optional_host_permissions;
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(m, null, 2));
  return dir;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function until(f, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f().catch(() => undefined);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); this.handlers = [];
    ws.addEventListener("message", e => {
      const m = JSON.parse(e.data);
      if (m.id && this.wait.has(m.id)) { const { ok, no } = this.wait.get(m.id); this.wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
      else for (const h of this.handlers) h(m);
    });
  }
  static async open(url) { const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); return new Cdp(ws); }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, no) => this.wait.set(id, { ok, no }));
  }
  close() { this.ws.close(); }
}

// A canned conversation for --mock: shows every card kind without a server.
const MOCK = String.raw`(() => {
  const enc = new TextEncoder();
  const sse = events => new ReadableStream({ async start(c) {
    for (const [ms, e] of events) { await new Promise(r => setTimeout(r, ms)); c.enqueue(enc.encode("data: " + JSON.stringify(e) + "\n\n")); }
    c.close(); } });
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  const real = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/api/health")) return json({ ok: true });
    if (u.endsWith("/api/auth/phone/start")) return json({ ok: true, masked: "+1 •••• 0100", code: "123456", resendAfterMs: 30000 });
    if (u.endsWith("/api/auth/phone/verify")) return json({ ok: true, owner: "smoke-account", phone: "+15555550100", links: [], token: "smoke-token" });
    if (u.endsWith("/api/auth/me")) return json({ signedIn: true, owner: "smoke-account", phone: "+15555550100", links: [] });
    if (u.includes("/api/chat/hello")) {
      const n = Number(sessionStorage.getItem("mockHello") || 0); sessionStorage.setItem("mockHello", String(n + 1));
      if (n === 0) return json({ text: "", cards: [], suggestions: [] });   // first open: a quiet network, the empty state
      return json({ text: "Good morning, Kenny. **2 changes** in your network this week.", cards: [
      { kind: "nudge", id: "n1", name: "Cole Atkinson", text: "Cole Atkinson may have moved from Shopify to Lightspeed", url: "https://www.linkedin.com/in/cole-atkinson-1a2b3c/" },
      { kind: "nudge", id: "n2", name: "Leonice Cheung", text: "Leonice Cheung posted about PM hiring 2 days ago", url: "https://leonice.dev/blog/pm-hiring" } ], suggestions: [] }); }
    if (u.includes("/api/chat/act")) { const b = JSON.parse(init.body); if (b.act === "messages") return json({ ok: true, card: { kind: "messages", id: "m1", runId: b.runId, pathId: b.pathId, items: [
      { label: "To Nicolas (ask for the intro)", text: "Hi Nicolas! Hope Waterloo's treating you well. Would you be up for introducing me to Leonice at Shopify? I'm trying to break into PM and her talk on merchant onboarding is exactly the work I want to do." },
      { label: "For Nicolas to forward to Leonice", text: "Leonice, meet Kenny: Waterloo CS/BBA, building commerce tools. He'd love 20 minutes on how you got into PM at Shopify." } ] } });
      return json({ ok: true, text: b.act === "tap" ? "Marked: you know them well. Paths will use them." : b.act === "dismiss" ? "Dismissed" : "Saved as someone you want to meet" }); }
    if (u.endsWith("/api/chat/tool-result")) return json({ ok: true });
    if (u.endsWith("/api/chat")) return new Response(sse([
      [200, { type: "turn", turnId: "t1" }],
      [300, { type: "progress", text: "Searching 'casting producers at MrBeast'" }],
      [900, { type: "progress", text: "Reading rachelmills.com" }],
      [900, { type: "progress", text: "Checking 2 findings against the page" }],
      [700, { type: "card", card: { kind: "person", id: "c1", name: "Rachel Mills", role: "Head of Casting & Talent", org: "MrBeast", why: "Runs casting for MrBeast's main channel, says so on her own site.", quote: "Rachel Mills is Head of Casting & Talent at MrBeast, where she leads contestant casting.", sourceUrl: "https://rachelmills.com/about", status: "lead", actions: ["save", "know_well", "know_bit", "dismiss"] } }],
      [200, { type: "card", card: { kind: "person", id: "c2", name: "Nicolas Grasset", role: "Engineering Manager", org: "Shopify", why: "Spoke with Leonice Cheung on the same Shopify Editions panel.", sourceUrl: "https://shopify.engineering/editions-panel", runId: "r_demo", personId: "nicolas-grasset", status: "near", actions: ["know_well", "know_bit", "dismiss"] } }],
      [300, { type: "card", card: { kind: "path", id: "p1", runId: "r_demo", pathId: "path_1", nodes: ["You", "Nicolas Grasset", "Leonice Cheung"], receipt: "Nicolas → Leonice: spoke on the same panel (shopify.engineering)", receiptUrl: "https://shopify.engineering/editions-panel", why: "Nicolas knows you well and shared a stage with Leonice in June." } }],
      [300, { type: "reply", text: "I found **Rachel Mills**, who runs casting at MrBeast (from her own site), and a warm path to Leonice at Shopify through Nicolas. Want me to write the messages?", suggestions: ["Write the messages", "Find more producers"] }],
      [100, { type: "done" }] ]), { headers: { "content-type": "text/event-stream" } });
    return real(url, init);
  };
})();`;

const QUIET_FIRST = String.raw`(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    if (String(url).includes("/api/chat/hello") && !sessionStorage.getItem("helloSeen")) {
      sessionStorage.setItem("helloSeen", "1");
      return new Response(JSON.stringify({ text: "", cards: [], suggestions: [] }), { headers: { "content-type": "application/json" } });
    }
    return real(url, init);
  };
})();`;

export async function launch({ onboarding = false, mock = false, linkedin = false } = {}) {
  const ext = testCopy();
  const profile = mkdtempSync(join(tmpdir(), "stanlead-chrome-"));
  const chrome = spawn(findChrome(), [
    "--headless=new", "--use-mock-keychain", "--password-store=basic", `--user-data-dir=${profile}`,
    `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, "--window-size=400,800",
    "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const port = await until(async () => { try { return readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch { return undefined; } }, 20_000, "Chrome");
  const http = `http://127.0.0.1:${port}`;
  const ver = await (await fetch(`${http}/json/version`)).json();
  const cdp = await Cdp.open(ver.webSocketDebuggerUrl);
  // An unpacked extension's id is the sha256 of its real path, hex mapped to a-p.
  const extId = createHash("sha256").update(realpathSync(ext)).digest("hex").slice(0, 32).replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)));
  await until(async () => (await cdp.send("Target.getTargets")).targetInfos.some(t => t.url.startsWith(`chrome-extension://${extId}/`)), 15_000, "the extension");
  const { targetId } = await cdp.send("Target.createTarget", { url: `chrome-extension://${extId}/sidepanel.html` });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  await s("Page.enable"); await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 400, height: 800, deviceScaleFactor: 2, mobile: false });
  if (mock) await s("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  // Live server: the first greeting of the session comes back quiet, so the empty state can be shot.
  else await s("Page.addScriptToEvaluateOnNewDocument", { source: QUIET_FIRST });
  const url = `chrome-extension://${extId}/sidepanel.html`;
  const evaluate = async expr => {
    const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const go = async () => { await s("Page.navigate", { url }); await until(() => evaluate("document.readyState === 'complete'"), 10_000, "the panel"); await sleep(400); };
  await go();
  const seed = setupDone => evaluate(`chrome.storage.local.clear().then(() => chrome.storage.local.set({ settings: { v: 2, setupDone: ${setupDone}, base: ${JSON.stringify(BASE)}, token: ${JSON.stringify(setupDone ? TOKEN : "")}, phone: ${JSON.stringify(setupDone ? "+1 •••• 0100" : "")}, account: ${JSON.stringify(setupDone ? ACCOUNT : "")}, name: ${JSON.stringify(setupDone ? NAME : "")}, linkedin: ${linkedin}, warned: { linkedin: ${linkedin} } } })).then(() => true)`);
  const page = {
    extId, evaluate,
    async reload() { await go(); },
    async seed(setupDone) { await seed(setupDone); await go(); },
    async scheme(dark) { await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "reduce" }] }); await sleep(150); },
    async screenshot(path, { dark = false } = {}) {
      await page.scheme(dark);
      const { data } = await s("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 400, height: 800, scale: 1 } });
      writeFileSync(path, Buffer.from(data, "base64"));
      return path;
    },
    async both(name) { return [await page.screenshot(join(OUT, `${name}-light.png`)), await page.screenshot(join(OUT, `${name}-dark.png`), { dark: true })]; },
    async step(n) { await evaluate(`(() => { document.querySelectorAll(".step").forEach(s => s.hidden = s.dataset.step !== "${n}"); document.querySelectorAll(".dots li").forEach(d => d.classList.toggle("on", Number(d.dataset.step) <= ${n})); return true; })()`); },
    async send(text) {
      await evaluate(`(() => { const i = document.getElementById("input"); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event("input")); document.getElementById("composer").requestSubmit(); return true; })()`);
      await until(() => evaluate(`document.getElementById("composer").classList.contains("busy")`), 5_000, "the turn to start");
    },
    async waitWorking() { return until(() => evaluate(`!!document.querySelector(".work-working")`), 60_000, "a working row"); },
    async waitDone(ms = TIMEOUT) { return until(() => evaluate(`!document.getElementById("composer").classList.contains("busy")`), ms, "the turn to finish"); },
    async scrollBottom() { await evaluate(`(() => { const t = document.getElementById("thread"); t.style.scrollBehavior = "auto"; t.scrollTop = t.scrollHeight; return true; })()`); await sleep(200); },
    async transcript() {
      return evaluate(`chrome.storage.local.get(null).then(v => { const k = Object.keys(v).find(k => k.startsWith("chat:" + ${JSON.stringify(ACCOUNT)} + ":")); return (k && v[k].items) || []; })`);
    },
  };
  const close = async () => { try { cdp.close(); } catch {} chrome.kill("SIGKILL"); };
  return { page, close };
}

function textOf(items) {
  return items.map(it => {
    if (it.kind === "user") return `YOU: ${it.text}`;
    if (it.kind === "assistant") return `STANLEAD: ${it.text}${it.suggestions?.length ? `\n  [suggestions: ${it.suggestions.join(" | ")}]` : ""}`;
    if (it.kind === "work") return `  (working: ${it.state}) ${it.steps.join(" → ")}`;
    if (it.kind === "card") { const c = it.card; return `  [${c.kind}] ${c.kind === "person" ? `${c.name}${c.role ? `, ${c.role}` : ""}${c.org ? ` at ${c.org}` : ""} · ${c.sourceUrl ?? ""}` : c.kind === "path" ? `${c.nodes.join(" → ")} · ${c.receipt}` : c.kind === "messages" ? c.items.map(m => m.label).join(" / ") : c.text}${it.done ? ` · ${it.done}` : ""}`; }
    if (it.kind === "error") return `  ERROR: ${it.text}`;
    return `  [${it.kind}] ${it.text ?? ""}`;
  }).join("\n");
}

async function main() {
  const { page, close } = await launch({ mock: flag("mock"), linkedin: flag("linkedin") });
  const shots = [];
  try {
    let n = 0;
    const tag = name => `${String(++n).padStart(2, "0")}-${name}`;
    if (flag("onboarding")) {
      await page.seed(false);
      shots.push(...await page.both(tag("setup-1")));
      await page.step(2); shots.push(...await page.both(tag("setup-2")));
      await page.step(3); shots.push(...await page.both(tag("setup-3")));
      await page.evaluate(`(() => { document.getElementById("li-switch").click(); return true; })()`); await sleep(150);
      shots.push(...await page.both(tag("setup-3-notice")));
    }
    await page.seed(true);
    await sleep(800);
    shots.push(...await page.both(tag("empty")));
    await page.reload(); await sleep(800);
    if (await page.evaluate(`document.querySelectorAll(".row").length > 0`)) shots.push(...await page.both(tag("hello")));
    for (const q of all("ask")) {
      await page.send(q);
      await page.waitWorking().catch(() => {});
      await page.scrollBottom();
      shots.push(...await page.both(tag("working")));
      await page.waitDone();
      await sleep(400);
      await page.scrollBottom();
      shots.push(...await page.both(tag("result")));
    }
    const items = await page.transcript();
    writeFileSync(join(OUT, "transcript.json"), JSON.stringify(items, null, 2));
    writeFileSync(join(OUT, "transcript.txt"), textOf(items));
    console.log(textOf(items));
    console.log(`\n${shots.length} screenshots in ${OUT}`);
  } finally { await close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(err => { console.error(err); process.exit(1); });
