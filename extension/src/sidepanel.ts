// The Scout panel (D52). Browser Scout: shows the plan (which saved pages, on which sites), asks
// Chrome for the optional permissions on the first Start, then hands the queue to the service
// worker and shows its live log. Pause, Resume and Stop go to the worker; closing this panel
// stops Scout. Server Scout stays available below as the no-browsing option.
import { listPeople, runScout } from "./api";
import { scoutLine } from "./scout";
import { BLOCKED_SITES, buildQueue, MAX_PAGES, originsFor, type BlockedSite, type QueueItem } from "./scout-plan";
import type { LogLine, RunnerEvent } from "./scout-runner";
import { ensureAccess, loadHelpers, loadSettings, type Settings } from "./settings";
import { $ } from "./dom";

const start = $<HTMLButtonElement>("start"), pause = $<HTMLButtonElement>("pause"), resume = $<HTMLButtonElement>("resume"), stop = $<HTMLButtonElement>("stop");
const log = $("log"), status = $("status"), empty = $("empty"), plan = $("plan"), progress = $("progress");
let settings: Settings = { base: "", owner: "" };
let queue: QueueItem[] = [];

function add(item: LogLine): void {
  empty.hidden = true;
  const li = document.createElement("li");
  li.className = item.cls;
  const kind = document.createElement("span");
  kind.className = "kind"; kind.textContent = item.kind;
  li.append(kind);
  if (item.url && /^https?:/.test(item.url)) {
    const a = document.createElement("a");
    a.href = item.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = item.text;
    li.append(a);
  } else li.append(document.createTextNode(item.text));
  log.append(li);
  li.scrollIntoView({ block: "nearest" });
}

// ---- The plan ----

async function loadPlan(): Promise<void> {
  settings = await loadSettings();
  const helpers = await loadHelpers();
  const allowed = (Object.keys(BLOCKED_SITES) as BlockedSite[]).filter(k => helpers.scoutAllow[k]).map(k => BLOCKED_SITES[k].label);
  $("policy").textContent = allowed.length
    ? `You allowed Scout on ${allowed.join(", ")} in Options. Their terms forbid automated browsing; your account could be restricted.`
    : "Scout skips LinkedIn, Instagram, X, TikTok and Facebook. Their terms forbid automated browsing.";
  $("owner-line").textContent = settings.owner ? `Your people: ${settings.owner} on ${settings.base}` : "";
  start.disabled = true;
  if (!settings.owner) { plan.textContent = "Set your StanLead link in Options to use Scout."; return; }
  try {
    const people = await listPeople(settings.base, settings.owner);
    queue = buildQueue(people, helpers.scoutAllow);
    const who = new Set(queue.map(q => q.personKey)).size;
    const sites = [...new Set(queue.map(q => new URL(q.url).hostname.replace(/^www\./, "")))];
    plan.textContent = queue.length
      ? `${queue.length} page${queue.length === 1 ? "" : "s"} for ${who} of your ${people.length} saved people, on ${sites.length} site${sites.length === 1 ? "" : "s"}${queue.length >= MAX_PAGES ? ` (the ${MAX_PAGES}-page cap)` : ""}.`
      : people.length ? "None of your saved people has a public page Scout may open. Save someone from their own site, Substack or YouTube." : "You haven't saved anyone yet.";
    $("sites").replaceChildren(...sites.map(s => Object.assign(document.createElement("li"), { textContent: s })));
    $("sites-wrap").hidden = !sites.length;
    start.disabled = !queue.length;
    const perms = { permissions: ["tabs", "tabGroups"], origins: originsFor(queue) };
    $("perm-note").hidden = !queue.length || await chrome.permissions.contains(perms);
  } catch (err) {
    plan.textContent = `Couldn't load your saved people: ${(err as Error).message}. Is StanLead running at ${settings.base}?`;
  }
}

// ---- The worker ----

const port = chrome.runtime.connect({ name: "scout" });
function show(e: Extract<RunnerEvent, { type: "state" }>) {
  const live = e.state === "running" || e.state === "paused";
  start.hidden = live; pause.hidden = e.state !== "running"; resume.hidden = e.state !== "paused"; stop.hidden = !live;
  progress.hidden = !e.total; progress.textContent = `${e.done} of ${e.total} pages`;
  status.textContent = e.status;
  if (!live) void loadPlan();
}
port.onMessage.addListener((msg: RunnerEvent | { type: "snapshot"; state: RunnerEvent | null; lines: LogLine[] }) => {
  if (msg.type === "snapshot") {
    msg.lines.forEach(add);
    if (msg.state?.type === "state") show(msg.state);
  } else if (msg.type === "state") show(msg);
  else if (msg.type === "log") add(msg.line);
});

start.addEventListener("click", async () => {
  if (!queue.length) return;
  // The first await is the permission request, so it still counts as this click.
  const origins = [...originsFor(queue), `${settings.base}/*`];
  const granted = await chrome.permissions.request({ permissions: ["tabs", "tabGroups"], origins });
  if (!granted) { status.textContent = "Scout needs those permissions to open pages. Nothing was opened."; return; }
  $("perm-note").hidden = true;
  log.replaceChildren(); empty.hidden = false;
  const win = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
  port.postMessage({ type: "start", queue, base: settings.base, owner: settings.owner, windowId: win.id });
});
pause.addEventListener("click", () => port.postMessage({ type: "pause" }));
resume.addEventListener("click", () => port.postMessage({ type: "resume" }));
stop.addEventListener("click", () => port.postMessage({ type: "stop" }));
$("reload").addEventListener("click", () => void loadPlan());
$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());

// ---- Server Scout (D51), unchanged ----

const run = $<HTMLButtonElement>("run"), runStop = $<HTMLButtonElement>("run-stop");
let ctl: AbortController | null = null;
run.addEventListener("click", async () => {
  const s = await loadSettings();
  if (!s.owner) { status.textContent = "Set your StanLead link in Options first."; return; }
  if (!(await ensureAccess(s.base))) { status.textContent = `Chrome needs access to ${s.base}.`; return; }
  ctl = new AbortController();
  run.disabled = true; runStop.hidden = false; status.textContent = "The StanLead server is reading public pages…";
  try {
    await runScout(s.base, s.owner, e => add(scoutLine(e)), ctl.signal);
    status.textContent = "Server Scout finished.";
  } catch (err) {
    if ((err as Error).name === "AbortError") status.textContent = "Stopped.";
    else add({ kind: "Error", cls: "error", text: `${(err as Error).message}. Is StanLead running at ${s.base}?` });
  } finally {
    run.disabled = false; runStop.hidden = true; ctl = null;
  }
});
runStop.addEventListener("click", () => ctl?.abort());

void loadPlan();
