// The Scout panel (D52). Browser Scout: shows the plan (which saved pages, on which sites), asks
// Chrome for the optional permissions on the first Start, then hands the queue to the service
// worker and shows its live log. Pause, Resume and Stop go to the worker; closing this panel
// stops Scout. Server Scout stays available below as the no-browsing option. Every failure shows
// here in words: nothing fails silently.
import { listPeople, runScout } from "./api";
import { scoutLine } from "./scout";
import { BLOCKED_SITES, buildQueue, originsFor, planMessage, type BlockedSite, type QueueItem } from "./scout-plan";
import type { LogLine, RunnerEvent } from "./scout-runner";
import { ensureAccess, loadHelpers, loadSettings, type Settings } from "./settings";
import { $ } from "./dom";

const start = $<HTMLButtonElement>("start"), pause = $<HTMLButtonElement>("pause"), resume = $<HTMLButtonElement>("resume"), stop = $<HTMLButtonElement>("stop");
const log = $("log"), status = $("status"), empty = $("empty"), plan = $("plan"), progress = $("progress");
let settings: Settings = { base: "", owner: "" };
let queue: QueueItem[] = [];

const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
const BADGE: Record<string, string> = { error: "!", done: "✓", nudge: "★" };

/** One log row: the site's initial, kind and host, the one-line result, a status dot. */
function add(item: LogLine): void {
  empty.hidden = true;
  const host = hostOf(item.url);
  const li = document.createElement("li");
  li.className = `entry ${item.cls}`.trim();
  const ini = document.createElement("span");
  ini.className = "ini"; ini.setAttribute("aria-hidden", "true");
  ini.textContent = BADGE[item.cls] ?? (host ? host[0].toUpperCase() : "·");
  const body = document.createElement("div");
  body.className = "entry-body";
  const meta = document.createElement("span");
  meta.className = "meta";
  meta.textContent = host ? `${item.kind} · ${host}` : item.kind;
  let text: HTMLElement;
  if (item.url && /^https?:/.test(item.url)) {
    const a = document.createElement("a");
    a.href = item.url; a.target = "_blank"; a.rel = "noopener";
    text = a;
  } else text = document.createElement("span");
  text.className = "line"; text.textContent = item.text; text.title = item.text;
  body.append(meta, text);
  const dot = document.createElement("span");
  dot.className = "sdot"; dot.setAttribute("aria-hidden", "true");
  li.append(ini, body, dot);
  log.append(li);
  li.scrollIntoView({ block: "nearest" });
}

/** The status line, in the error style when something went wrong. */
function say(text: string, kind: "" | "error" = "") {
  status.textContent = text;
  status.className = kind ? "state state-error" : "small muted";
  status.hidden = !text;
}

/** A failure the user must see: the status line in the error style, and a line in the log. */
function fail(text: string) {
  say(text, "error");
  add({ kind: "Error", cls: "error", text });
}

// ---- The plan ----

/** The plan line, styled as an empty or error state when there's nothing Scout can do. */
function setPlan(kind: "" | "empty" | "error", text: string) {
  plan.textContent = text;
  plan.className = kind ? `state state-${kind}` : "plan-line";
}

async function loadPlan(): Promise<void> {
  settings = await loadSettings();
  const helpers = await loadHelpers();
  const allowed = (Object.keys(BLOCKED_SITES) as BlockedSite[]).filter(k => helpers.scoutAllow[k]).map(k => BLOCKED_SITES[k].label);
  $("policy").textContent = allowed.length
    ? `You allowed Scout on ${allowed.join(", ")} in Options. Their terms forbid automated browsing; your account could be restricted.`
    : "Scout skips LinkedIn, Instagram, X, TikTok and Facebook. Their terms forbid automated browsing.";
  $("owner-line").textContent = settings.owner ? `Your people: ${settings.owner} on ${settings.base}` : "";
  start.disabled = true;
  queue = [];
  if (!settings.owner) { setPlan("error", "Set Your StanLead link in Options to use Scout. Your saved people are kept under it."); return; }
  try {
    const people = await listPeople(settings.base, settings.owner);
    queue = buildQueue(people, helpers.scoutAllow);
    const sites = [...new Set(queue.map(q => hostOf(q.url)))];
    setPlan(queue.length ? "" : "empty", planMessage(people, queue, { owner: settings.owner, base: settings.base, allow: helpers.scoutAllow }));
    $("sites").replaceChildren(...sites.map(s => Object.assign(document.createElement("li"), { textContent: s })));
    $("sites-wrap").hidden = !sites.length;
    start.disabled = !queue.length;
    const perms = { permissions: ["tabs", "tabGroups"], origins: originsFor(queue) };
    $("perm-note").hidden = !queue.length || await chrome.permissions.contains(perms).catch(() => false);
  } catch (err) {
    setPlan("error", `Couldn't load your saved people: ${(err as Error).message}. Is StanLead running at ${settings.base}?`);
  }
}

// ---- The worker ----

// The worker sleeps when idle and can restart: reconnect, and say so if a run was cut off.
let port: chrome.runtime.Port;
let live = false;
function connect() {
  port = chrome.runtime.connect({ name: "scout" });
  port.onMessage.addListener((msg: RunnerEvent | { type: "snapshot"; state: RunnerEvent | null; lines: LogLine[] }) => {
    if (msg.type === "snapshot") {
      if (!log.childElementCount) msg.lines.forEach(add);
      if (msg.state?.type === "state") show(msg.state);
    } else if (msg.type === "state") show(msg);
    else if (msg.type === "log") add(msg.line);
  });
  port.onDisconnect.addListener(() => {
    if (live) {
      show({ type: "state", state: "stopped", done: 0, total: 0, status: "" });
      fail("Scout stopped: the extension's background worker restarted. Press Run Scout in this browser to start again.");
    }
    setTimeout(connect, 200);
  });
}
function show(e: Extract<RunnerEvent, { type: "state" }>) {
  live = e.state === "running" || e.state === "paused";
  start.hidden = live; pause.hidden = e.state !== "running"; resume.hidden = e.state !== "paused"; stop.hidden = !live;
  if (live) $("perm-note").hidden = true;
  progress.hidden = !e.total;
  $("progress-text").textContent = `${e.done} of ${e.total} pages`;
  $("progress-fill").style.width = `${e.total ? Math.round((e.done / e.total) * 100) : 0}%`;
  if (e.status) say(e.status);
  if (!live) void loadPlan();
}
connect();
// Messages keep the worker awake through slow page loads and StanLead replies (MV3 stops a worker
// after 30 s without events), and only while a run is live.
setInterval(() => { if (live) try { port.postMessage({ type: "ping" }); } catch { /* reconnecting */ } }, 20_000);

start.addEventListener("click", async () => {
  if (!queue.length) { fail("Nothing to scout yet: see the plan above."); return; }
  say("");
  // The permission request must be the first await, so it still counts as this click.
  const origins = [...originsFor(queue), `${settings.base}/*`];
  let granted: boolean;
  try {
    granted = await chrome.permissions.request({ permissions: ["tabs", "tabGroups"], origins });
  } catch (err) {
    fail(`Chrome refused Scout's permission request: ${(err as Error).message}`);
    return;
  }
  if (!granted) { fail("Scout needs those permissions to open pages. Nothing was opened. Press Run Scout in this browser again and choose Allow."); return; }
  $("perm-note").hidden = true;
  log.replaceChildren(); empty.hidden = false;
  try {
    const win = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
    port.postMessage({ type: "start", queue, base: settings.base, owner: settings.owner, windowId: win.id });
    say("Starting Scout…");
  } catch (err) {
    fail(`Couldn't start Scout: ${(err as Error).message}`);
  }
});
const send = (type: string) => { try { port.postMessage({ type }); } catch (err) { fail(`Couldn't reach Scout: ${(err as Error).message}`); } };
pause.addEventListener("click", () => send("pause"));
resume.addEventListener("click", () => send("resume"));
stop.addEventListener("click", () => send("stop"));
$("reload").addEventListener("click", () => void loadPlan());
$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());

// ---- Server Scout (D51), unchanged ----

const run = $<HTMLButtonElement>("run"), runStop = $<HTMLButtonElement>("run-stop");
let ctl: AbortController | null = null;
run.addEventListener("click", async () => {
  const s = await loadSettings();
  if (!s.owner) { fail("Set your StanLead link in Options first."); return; }
  if (!(await ensureAccess(s.base).catch(() => false))) { fail(`Chrome needs access to ${s.base}.`); return; }
  ctl = new AbortController();
  run.disabled = true; runStop.hidden = false; say("The StanLead server is reading public pages…");
  try {
    await runScout(s.base, s.owner, e => add(scoutLine(e)), ctl.signal);
    say("Server Scout finished.");
  } catch (err) {
    if ((err as Error).name === "AbortError") say("Stopped.");
    else fail(`${(err as Error).message}. Is StanLead running at ${s.base}?`);
  } finally {
    run.disabled = false; runStop.hidden = true; ctl = null;
  }
});
runStop.addEventListener("click", () => ctl?.abort());

void loadPlan();
