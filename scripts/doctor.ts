// pnpm run doctor [--label demo]
// A 30-second preflight before a demo: env, database, disk, the pinned run, and one tiny live
// call to each provider. Prints a table and exits 1 if anything critical failed. Prints variable
// names and model ids only, never a key's value.
import { statfsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadDotEnv } from "./load-env";
import { cacheKey } from "../lib/cache";
import { TABLES, db, findPinned } from "../lib/db";
import { getEnv, isLocalUrl, type Env } from "../lib/env";
import { fetchPage } from "../lib/fetchPage";
import { httpFetch, timeoutSignal } from "../lib/http";
import { RunHandle } from "../lib/registry";
import { newSnapshot } from "../lib/runner";
import { canonicalUrl, search } from "../lib/search";

type Status = "ok" | "warn" | "fail";
type Check = { name: string; status: Status; detail: string; critical: boolean; ms?: number };

const NET_TIMEOUT_MS = 15_000;
const PROBE_URL = "https://www.paulgraham.com/greatwork.html";   // plain HTML, stable for years
const PROBE_QUERY = "Golden Gate Bridge";
const MIN_DISK_MB = 500;

const checks: Check[] = [];
const add = (c: Check) => { checks.push(c); };
const ok = (name: string, detail: string, critical = true, ms?: number) => add({ name, status: "ok", detail, critical, ms });
const warn = (name: string, detail: string, ms?: number) => add({ name, status: "warn", detail, critical: false, ms });
const fail = (name: string, detail: string, critical = true, ms?: number) => add({ name, status: critical ? "fail" : "warn", detail, critical, ms });

async function timed<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<{ value?: T; error?: string; ms: number }> {
  const t0 = Date.now();
  try {
    return { value: await fn(timeoutSignal(NET_TIMEOUT_MS)), ms: Date.now() - t0 };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 };
  }
}

// ---- Local checks ----

function node() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 20) ok("Node", `v${process.versions.node}`);
  else fail("Node", `v${process.versions.node}; needs 20 or newer`);
}

function envVars(): Env | undefined {
  let env: Env;
  try { env = getEnv(); } catch (e) { fail("Env valid", (e as Error).message); return; }
  const has = (k: string) => !!process.env[k]?.trim();
  const searchKey = has("SEARCH_API_KEY") || (env.SEARCH_PROVIDER === "exa" && has("EXA_API_KEY"));
  const required = ["OPENROUTER_API_KEY", "MODEL_FAST", "MODEL_STRONG", "PUBLIC_BASE_URL"];
  const missing = required.filter(k => !has(k));
  if (!searchKey) missing.push(env.SEARCH_PROVIDER === "exa" ? "SEARCH_API_KEY or EXA_API_KEY" : "SEARCH_API_KEY");
  if (missing.length) fail("Env (required)", `missing: ${missing.join(", ")}`);
  else ok("Env (required)", `${[...required, env.SEARCH_PROVIDER === "exa" && !has("SEARCH_API_KEY") ? "EXA_API_KEY" : "SEARCH_API_KEY"].join(", ")} set`);

  const optional = ["MODEL_VISION", "SEARCH_FALLBACK", "SEARCH_FALLBACK_KEY", "JINA_API_KEY", "DATA_DIR", "CACHE_PATH"];
  const absent = optional.filter(k => !has(k));
  if (absent.length) warn("Env (optional)", `not set: ${absent.join(", ")}`);
  else ok("Env (optional)", `${optional.join(", ")} set`, false);
  return env;
}

function config(env: Env) {
  const url = env.PUBLIC_BASE_URL;
  const deployed = process.env.NODE_ENV === "production" ? "NODE_ENV=production" : process.env.RAILWAY_ENVIRONMENT?.trim() ? "RAILWAY_ENVIRONMENT is set" : "";
  if (!process.env.PUBLIC_BASE_URL?.trim()) fail("PUBLIC_BASE_URL", `not set; card and Text StanLead links will point at ${url}`);
  else if (deployed && isLocalUrl(url)) warn("PUBLIC_BASE_URL", `${url} is localhost but ${deployed}: card and Text StanLead links won't open for anyone else. Set it to the public https URL`);
  else if (!url.startsWith("https://")) warn("PUBLIC_BASE_URL", `${url}: not HTTPS, so card links and the vouch mic won't work on phones`);
  else ok("PUBLIC_BASE_URL", url);
  const port = portMismatch(url, process.env.PORT);
  if (port) warn("PUBLIC_BASE_URL port", `links will point at :${port.url} while the server runs on :${port.server} (PORT). Set PUBLIC_BASE_URL=http://localhost:${port.server} or unset it`);
  if (env.ALLOW_MOCK) ok("ALLOW_MOCK", "1: /?mock=1 and the demo card are available as a fallback", false);
  else warn("ALLOW_MOCK", "0: the /?mock=1 fallback is off");
  ok("MESSAGING", env.MESSAGING, false);
  if (env.MESSAGING === "pingram") {
    // D64: names only, never values.
    const miss = (["PINGRAM_API_KEY", "PINGRAM_WEBHOOK_SECRET"] as const).filter(k => !env[k]);
    if (miss.length) fail("Pingram", `MESSAGING=pingram but ${miss.join(", ")} not set: no texts ${miss.includes("PINGRAM_API_KEY") ? "go out" : "are accepted"}`);
    else ok("Pingram", `type ${env.PINGRAM_SMS_TYPE}, ${env.PINGRAM_BASE_URL ?? "US region"}; webhook ${env.PUBLIC_BASE_URL}/api/sms/pingram`, false);
  }
  ok("Models", `fast ${env.MODEL_FAST ?? "-"}, strong ${env.MODEL_STRONG ?? "-"}, vision ${env.MODEL_VISION ?? "-"}`, false);
}

// Live round 4: .env.local said localhost:3000, the server ran with PORT=3161, and every Text
// StanLead and card link pointed at :3000. Only for a localhost URL: a public URL has its own port.
function portMismatch(url: string, port?: string): { url: string; server: string } | undefined {
  const server = port?.trim();
  if (!server || !/^\d{1,5}$/.test(server) || !isLocalUrl(url)) return undefined;
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  const at = u.port || (u.protocol === "https:" ? "443" : "80");
  return at === server ? undefined : { url: at, server };
}

function database(env: Env, labels: string[]) {
  try {
    const names = new Set((db().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(r => r.name));
    const missing = TABLES.filter(t => !names.has(t));
    if (missing.length) return fail("Database", `${env.CACHE_PATH}: missing tables ${missing.join(", ")}`);
    const n = (sql: string) => (db().prepare(sql).get() as { n: number }).n;
    ok("Database", `${env.CACHE_PATH}: ${TABLES.length} tables, ${n("SELECT COUNT(*) AS n FROM runs")} runs, ${n("SELECT COUNT(*) AS n FROM kv")} cache rows`);
  } catch (e) {
    return fail("Database", `${env.CACHE_PATH}: ${(e as Error).message}`);
  }
  labels.forEach((label, i) => {
    const run = findPinned(label);
    const name = `Pinned "${label}"`;
    if (!run) return fail(name, `none: pin one with pnpm cli … --live --pin ${label}`, i === 0);
    const detail = `${run.id} (${run.status}): "${run.goal.slice(0, 50)}"`;
    if (run.status !== "completed") return fail(name, `${detail}; only a completed run replays phase 2`, i === 0);
    ok(name, detail, i === 0);
  });
}

function disk(env: Env) {
  const dir = resolve(env.CACHE_PATH === ":memory:" ? env.DATA_DIR : dirname(env.CACHE_PATH));
  try {
    const s = statfsSync(dir);
    const mb = Math.floor((s.bavail * s.bsize) / 1024 / 1024);
    if (mb < MIN_DISK_MB) fail("Disk", `${mb} MB free at ${dir}`);
    else ok("Disk", `${(mb / 1024).toFixed(1)} GB free at ${dir}`);
  } catch (e) {
    fail("Disk", `${dir}: ${(e as Error).message}`);
  }
}

// ---- Live checks (one tiny call each) ----

async function searchCheck(env: Env) {
  // Drop the cached answer first, so the probe really reaches the provider.
  for (const p of [env.SEARCH_PROVIDER, env.SEARCH_FALLBACK].filter(Boolean)) {
    db().prepare("DELETE FROM kv WHERE key = ?").run(cacheKey("search", `${p}:${PROBE_QUERY.toLowerCase()}:1`));
  }
  const used: string[] = [];
  const h = new RunHandle(newSnapshot("doctor", { name: "Doctor", links: [] }, "doctor"));
  h.subscribe(-1, e => { if (e.type === "debug" && e.kind === "search") used.push(e.detail.tag); });
  const r = await timed(signal => search(PROBE_QUERY, 1, signal, h));
  const via = used.find(t => t.startsWith("fallback:")) ? `${env.SEARCH_FALLBACK} (primary ${env.SEARCH_PROVIDER} failed, using the fallback)` : env.SEARCH_PROVIDER;
  if (r.error) return fail("Search", `${env.SEARCH_PROVIDER}: ${r.error}`, true, r.ms);
  if (!r.value?.length) return fail("Search", `${via}: answered with no results`, true, r.ms);
  if (via !== env.SEARCH_PROVIDER) return warn("Search", via, r.ms);
  ok("Search", `${via}: ${r.value.length} result`, true, r.ms);
}

async function llmCheck(env: Env, tier: "fast" | "strong") {
  const model = tier === "fast" ? env.MODEL_FAST : env.MODEL_STRONG;
  const name = `LLM ${tier}`;
  if (!model || !env.OPENROUTER_API_KEY) return fail(name, "model or key not set");
  // Straight to OpenRouter, not through llm(): the cache would answer instead of the model.
  const r = await timed(async signal => {
    const res = await httpFetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: "user", content: "Reply with OK." }] }),
      signal,
    });
    const body = await res.json().catch(() => ({})) as { error?: { message?: string } };
    if (!res.ok) throw new Error(`HTTP ${res.status}${body.error?.message ? `: ${body.error.message.slice(0, 80)}` : ""}`);
  });
  if (r.error) return fail(name, `${model}: ${r.error}`, true, r.ms);
  ok(name, model, true, r.ms);
}

async function pageCheck() {
  db().prepare("DELETE FROM kv WHERE key = ?").run(cacheKey("page", canonicalUrl(PROBE_URL)));
  const r = await timed(signal => fetchPage(PROBE_URL, undefined, { signal }));
  if (r.error) return fail("Page fetch", `${PROBE_URL}: ${r.error}`, true, r.ms);
  if (!r.value) return fail("Page fetch", `${PROBE_URL}: no readable text`, true, r.ms);
  const detail = `${PROBE_URL} via ${r.value.via}, ${r.value.text.length} chars`;
  if (r.value.via !== "direct") return warn("Page fetch", `${detail}; the direct read failed`, r.ms);
  ok("Page fetch", detail, true, r.ms);
}

async function jinaCheck(env: Env) {
  const r = await timed(async signal => {
    const res = await httpFetch(`https://r.jina.ai/${PROBE_URL}`, {
      headers: { Accept: "text/plain", ...(env.JINA_API_KEY ? { Authorization: `Bearer ${env.JINA_API_KEY}` } : {}) },
      signal,
    });
    await res.body?.cancel();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  });
  if (r.error) return warn("Jina", `${r.error}; login-walled pages fall back to snippets`, r.ms);
  ok("Jina", env.JINA_API_KEY ? "reachable (with key)" : "reachable (no key, lower rate limit)", false, r.ms);
}

// ---- Output ----

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (s: Status, text: string) => !COLOR ? text : `\x1b[${s === "ok" ? 32 : s === "warn" ? 33 : 31}m${text}\x1b[0m`;
const LABEL: Record<Status, string> = { ok: "PASS", warn: "WARN", fail: "FAIL" };

function print(totalMs: number) {
  const w = Math.max(...checks.map(c => c.name.length));
  console.log("");
  for (const c of checks) {
    const ms = c.ms !== undefined ? `${String(c.ms).padStart(5)} ms` : "        ";
    console.log(`${paint(c.status, LABEL[c.status])}  ${c.name.padEnd(w)}  ${ms}  ${c.detail}`);
  }
  const failed = checks.filter(c => c.status === "fail");
  const warned = checks.filter(c => c.status === "warn");
  console.log(`\n${checks.length - failed.length - warned.length} passed, ${warned.length} warnings, ${failed.length} critical failures (${(totalMs / 1000).toFixed(1)} s)`);
  if (failed.length) console.log(paint("fail", `Not demo-ready: fix ${failed.map(c => c.name).join(", ")}.`));
}

function labelsFrom(argv: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--label" && argv[i + 1]) out.push(argv[++i]);
    else throw new Error(`Unknown argument: ${argv[i]} (use --label <pinned label>)`);
  }
  return out.length ? out : ["demo", "backup-creator", "backup-job"];
}

async function main() {
  const t0 = Date.now();
  loadDotEnv();
  const labels = labelsFrom(process.argv.slice(2));
  node();
  const env = envVars();
  if (env) {
    config(env);
    database(env, labels);
    disk(env);
    await Promise.all([searchCheck(env), llmCheck(env, "fast"), llmCheck(env, "strong"), pageCheck(), jinaCheck(env)]);
  }
  print(Date.now() - t0);
  return checks.some(c => c.status === "fail") ? 1 : 0;
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
