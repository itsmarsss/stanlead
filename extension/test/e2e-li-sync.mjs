#!/usr/bin/env node
// The connections sync in a REAL Chrome against the local LinkedIn fixture (D59). Not a vitest
// file. Never loads linkedin.com: the test build points "LinkedIn" at http://localhost:<port>.
//
//   STANLEAD_TEST_LI_ORIGIN=http://localhost:47123 STANLEAD_TEST_STEP_MS=1000 node extension/build.mjs
//   node extension/test/e2e-li-sync.mjs [--ext extension/dist-test] [--port 47123] [--stuck 60] [--cap 500] [--label new]
//   node extension/test/e2e-li-sync.mjs --index     (D56's indexer instead: one job, a people search paged with Next)
//
// What it does: starts li-fixture.mjs on the port (237 connections behind lazy loading in a nested
// scroll container, "Show more results", and the 1st-degree people search), launches Chrome for
// Testing headed (not headless: background tabs must behave as on her machine) with the built
// extension, opens the extension's options page in the foreground, and from it sends the
// LinkedIn port a "sync". The extension opens its own LinkedIn tab with active:false, in the
// background, as it does for her. The harness's DevTools client attaches only to the options page,
// never to that tab. It prints how many connections StanLead imported, whether the scout tab
// stayed in the background, button presses (and how many were real input), any press of a
// button Scout must never press, and the extension's log. Exit code 0 when it ran to the end.
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findChrome } from "./smoke-chat.mjs";
import { startFixture, TOTAL } from "./li-fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const EXT = realpathSync(resolve(opt("ext", join(here, "../dist-test"))));
const PORT = Number(opt("port", "47123"));
const STUCK = Number(opt("stuck", "0"));
const CAP = Number(opt("cap", "500"));
const LABEL = opt("label", "run");
const INDEX = argv.includes("--index");
const TIMEOUT = Number(opt("timeout", "600")) * 1000;
const ORIGIN = `http://localhost:${PORT}`;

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
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map();
    ws.addEventListener("message", e => {
      const m = JSON.parse(e.data);
      if (m.id && this.wait.has(m.id)) { const { ok, no } = this.wait.get(m.id); this.wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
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

const manifest = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
if (!manifest.host_permissions.includes(`${ORIGIN}/*`)) throw new Error(`${EXT} isn't a test build for ${ORIGIN} (build it with STANLEAD_TEST_LI_ORIGIN=${ORIGIN})`);

const server = await startFixture(PORT);
const post = (p, b) => fetch(`${ORIGIN}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b ?? {}) });
await post("/__reset");
if (STUCK || INDEX) await post("/__mode", { stuck: STUCK, index: INDEX });

const profile = mkdtempSync(join(tmpdir(), "stanlead-e2e-"));
const chrome = spawn(findChrome(), [
  "--use-mock-keychain", "--password-store=basic", `--user-data-dir=${profile}`,
  `--load-extension=${EXT}`, `--disable-extensions-except=${EXT}`, "--window-size=1200,900",
  "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", `${ORIGIN}/control`,
], { stdio: ["ignore", "ignore", "pipe"] });
let code = 1;
try {
  const port = await until(async () => { try { return readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch { return undefined; } }, 20_000, "Chrome");
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const cdp = await Cdp.open(ver.webSocketDebuggerUrl);
  const extId = createHash("sha256").update(EXT).digest("hex").slice(0, 32).replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)));
  await until(async () => (await cdp.send("Target.getTargets")).targetInfos.some(t => t.url.startsWith(`chrome-extension://${extId}/`)), 15_000, "the extension");
  const { targetId } = await cdp.send("Target.createTarget", { url: `chrome-extension://${extId}/options.html` });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const evaluate = async expr => {
    const r = await cdp.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await until(() => evaluate("document.readyState === 'complete'"), 10_000, "the options page");
  const ACCOUNT = "fixture-account";
  if (INDEX) {
    // D56's indexer: settings with LinkedIn on and onboarding done, then StanLead "open" (the
    // li-index port); it claims the fixture's one job and pages a people search with Next.
    await evaluate(`(async () => {
      await chrome.storage.local.set({ settings: { v: 2, setupDone: true, base: ${JSON.stringify(ORIGIN)}, token: "fixture-token", phone: "+1 •••• 0100", account: ${JSON.stringify(ACCOUNT)}, name: "", linkedin: true, warned: { linkedin: true } }, liGraphOnboarded: ${JSON.stringify(ACCOUNT)} });
      window.__events = [];
      const port = chrome.runtime.connect({ name: "li-index" });
      port.onMessage.addListener(m => window.__events.push(m.type === "li-index" ? { type: "state", state: m.status.state, status: m.status.label } : m));
      setInterval(() => port.postMessage({ type: "ping" }), 10_000);
      return true;
    })()`);
  } else {
    await evaluate(`(async () => {
      await chrome.storage.sync.set({ scoutAllow: { linkedin: true } });
      await chrome.storage.local.set({ settings: { v: 2, setupDone: true, base: ${JSON.stringify(ORIGIN)}, token: "fixture-token", phone: "+1 •••• 0100", account: ${JSON.stringify(ACCOUNT)}, name: "", linkedin: true, warned: { linkedin: true } } });
      window.__events = [];
      const port = chrome.runtime.connect({ name: "linkedin" });
      port.onMessage.addListener(m => window.__events.push(m));
      port.postMessage({ type: "sync", cap: ${CAP} });
      return true;
    })()`);
  }
  const started = Date.now();
  let background = true, sawTab = false, last = "";
  let end;
  for (;;) {
    await sleep(1_000);
    const tabs = await evaluate(`chrome.tabs.query({}).then(ts => ts.map(t => ({ url: t.url, active: t.active, status: t.status })))`);
    for (const t of tabs) if (t.url.startsWith(ORIGIN) && !t.url.endsWith("/control")) { sawTab = true; if (t.active) background = false; if (process.env.E2E_DEBUG) console.log(`    tab ${t.status} ${t.url.slice(ORIGIN.length, ORIGIN.length + 40)}`); }
    const events = await evaluate("window.__events");
    const state = events.filter(e => e.type === "state").at(-1);
    if (state && state.status !== last) { last = state.status; console.log(`  [${((Date.now() - started) / 1000).toFixed(0)}s] ${state.state}: ${state.status}`); }
    const job = INDEX ? (await (await fetch(`${ORIGIN}/__stats`)).json()).job : null;
    if (INDEX && job && (job.state === "done" || job.state === "failed")) { end = { state: { state: job.state, status: JSON.stringify(job) }, events }; break; }
    if (!INDEX && state && (state.state === "done" || state.state === "stopped")) { end = { state, events }; break; }
    if (Date.now() - started > TIMEOUT) { end = { state: { state: "timed out", status: "" }, events }; break; }
  }
  const stats = await (await fetch(`${ORIGIN}/__stats`)).json();
  console.log("\nExtension log:");
  for (const e of end.events) if (e.type === "log") console.log(`  ${e.line.kind}: ${e.line.text}`);
  const secs = ((Date.now() - started) / 1000).toFixed(0);
  const tab = `scout tab ${sawTab ? (background ? "stayed in the background" : "WAS ACTIVE at some point") : "never seen"}; presses of Show more/Next: ${stats.presses} (${stats.trusted} real input); forbidden presses: ${stats.violations}`;
  if (INDEX) console.log(`\nRESULT ${LABEL}: indexer job ${end.state.state} (${end.state.status}); ingested ${stats.ingested} people from the paged search in ${secs}s; ${tab}`);
  else console.log(`\nRESULT ${LABEL}: imported ${stats.imported} of ${TOTAL} fixture connections (${stats.photos} with a photo, ${stats.photosRight} their own) in ${secs}s (${end.state.state}); ${tab}${STUCK ? `; list stuck at ${STUCK}` : ""}`);
  code = end.state.state === "done" && stats.violations === 0 ? 0 : 1;
  cdp.close();
} finally {
  chrome.kill();
  server.close();
  server.closeAllConnections?.();
}
process.exit(code);
